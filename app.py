# app.py
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import Flask, jsonify, request, send_from_directory, render_template, make_response
from flask_cors import CORS
from flask_login import LoginManager, UserMixin, login_user, logout_user, current_user
from jinja2 import ChoiceLoader, FileSystemLoader
from werkzeug.utils import secure_filename

from models import db, User, Page, Product, Article, SiteSetting, DEFAULT_DB_PATH, seed_database

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
TEMPLATES_SUBDIR = os.path.join(BASE_DIR, "templates")
STATIC_DIR = os.path.join(BASE_DIR, "static")
UPLOAD_DIR = os.path.join(STATIC_DIR, "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)

ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "admin@oilandolive.estate")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "OliveEstate2026!")
JWT_SECRET = os.environ.get("JWT_SECRET") or os.environ.get("SECRET_KEY") or "dev-only-change-me-in-prod"
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif"}
raw_cors_origins = os.environ.get("CORS_ORIGINS", "*").strip()
if not raw_cors_origins or raw_cors_origins == "*":
    ALLOWED_ORIGINS = r".*"
else:
    ALLOWED_ORIGINS = [o.strip() for o in raw_cors_origins.split(",") if o.strip()]

app = Flask(__name__, template_folder=BASE_DIR, static_folder=STATIC_DIR)

# Look in both project root and templates/ subfolder seamlessly
loader_paths = [BASE_DIR]
if os.path.isdir(TEMPLATES_SUBDIR):
    loader_paths.insert(0, TEMPLATES_SUBDIR)
app.jinja_loader = ChoiceLoader([FileSystemLoader(p) for p in loader_paths])

app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY") or JWT_SECRET
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024  # 8 MB upload limit

CORS(app, supports_credentials=True, resources={r"/api/*": {"origins": ALLOWED_ORIGINS}})
db.init_app(app)

login_manager = LoginManager()
login_manager.init_app(app)


class AuthUser(UserMixin):
    def __init__(self, db_user: User):
        self.id = str(db_user.id)
        self.db_user = db_user

    @property
    def role(self):
        return self.db_user.role

    @property
    def email(self):
        return self.db_user.email


@login_manager.user_loader
def load_user(user_id):
    u = db.session.get(User, int(user_id)) if str(user_id).isdigit() else None
    return AuthUser(u) if u else None


def create_jwt_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.id,
        "email": user.email,
        "role": user.role,
        "exp": now + timedelta(hours=24),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def decode_jwt_token(token: str):
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None


def get_request_user():
    """Supports Bearer JWT token, `auth_token` cookie, or active Flask-Login session."""
    auth_header = request.headers.get("Authorization", "")
    token = None
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
    elif request.cookies.get("auth_token"):
        token = request.cookies.get("auth_token")

    if token:
        claims = decode_jwt_token(token)
        if claims and claims.get("sub"):
            user = db.session.get(User, int(claims["sub"]))
            if user:
                return user

    if current_user.is_authenticated and getattr(current_user, "db_user", None):
        return current_user.db_user

    return None


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_request_user()
        if not user:
            return jsonify({"error": "Authentication required", "code": 401}), 401
        if (user.role or "").lower() != "admin":
            return jsonify({"error": "Forbidden: Admin privileges required", "code": 403}), 403
        request.admin_user = user
        return fn(*args, **kwargs)

    return wrapper


def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


# -----------------------------------------------------------------------------
# PAGE ROUTES (SERVING MASTER HTML FILES)
# -----------------------------------------------------------------------------
@app.route("/")
def index():
    return render_template("cellar2.html")


@app.route("/<path:filename>")
def serve_html_or_static(filename):
    if filename.startswith("api/"):
        return jsonify({"error": "Endpoint not found"}), 404

    # Alias legacy/typo filenames to canonical template names
    aliases = {
        "curlinary-journal.html": "culinary-journal.html",
        "curlinary-journal_3.html": "culinary-journal.html",
    }
    target = aliases.get(filename, filename)

    html_pages = {
        "cellar2.html",
        "culinary-journal.html",
        "Early_Harvest.html",
        "Harvest-Club.html",
        "Liquid_Gold.html",
        "Olive-Groves.html",
        "Admin_panel.html",
    }
    if target in html_pages:
        return render_template(target)

    # Block direct download of backend Python/DB files
    if target.endswith((".py", ".db", ".sqlite", ".sqlite3", ".env")):
        return jsonify({"error": "Forbidden"}), 403

    file_path = os.path.join(BASE_DIR, target)
    if os.path.isfile(file_path):
        return send_from_directory(BASE_DIR, target)

    return jsonify({"error": "Not found"}), 404


# -----------------------------------------------------------------------------
# PUBLIC & SETTINGS API ROUTES
# -----------------------------------------------------------------------------
@app.get("/api/pages")
def api_list_pages():
    include_inactive = request.args.get("all", "false").lower() == "true"
    query = Page.query.order_by(Page.nav_order.asc(), Page.id.asc())
    if not include_inactive:
        query = query.filter_by(is_active=True)
    pages = [p.to_dict() for p in query.all()]
    return jsonify({"pages": pages}), 200


@app.get("/api/pages/<slug>")
def api_get_page(slug):
    normalized = slug.lower().replace(".html", "").replace("_", "-")
    page = Page.query.filter_by(slug=normalized).first()
    if not page:
        return jsonify({"error": f"Page '{slug}' not found"}), 404
    if not page.is_active and request.args.get("preview") != "1":
        return jsonify({"error": "Page is currently inactive", "page": page.to_dict()}), 404

    products = [
        pr.to_dict()
        for pr in Product.query.filter_by(page_slug=page.slug, is_published=True)
        .order_by(Product.id.desc())
        .all()
    ]
    articles = [
        ar.to_dict()
        for ar in Article.query.filter_by(page_slug=page.slug, is_published=True)
        .order_by(Article.created_at.desc())
        .all()
    ]
    return jsonify({"page": page.to_dict(), "products": products, "articles": articles}), 200


@app.get("/api/products")
def api_get_products():
    page_param = request.args.get("page", "").strip().lower().replace("_", "-")
    featured_only = request.args.get("featured", "").lower() == "true"
    include_unpublished = request.args.get("all", "false").lower() == "true"

    query = Product.query
    if not include_unpublished:
        query = query.filter_by(is_published=True)
    if page_param and page_param != "all":
        query = query.filter_by(page_slug=page_param)
    if featured_only:
        query = query.filter_by(is_featured=True)

    products = [p.to_dict() for p in query.order_by(Product.is_featured.desc(), Product.id.desc()).all()]
    return jsonify({"products": products, "count": len(products)}), 200


@app.get("/api/articles")
def api_get_articles():
    page_param = request.args.get("page", "").strip().lower().replace("_", "-")
    include_unpublished = request.args.get("all", "false").lower() == "true"

    query = Article.query
    if not include_unpublished:
        query = query.filter_by(is_published=True)
    if page_param and page_param != "all":
        query = query.filter_by(page_slug=page_param)

    articles = [a.to_dict() for a in query.order_by(Article.created_at.desc(), Article.id.desc()).all()]
    return jsonify({"articles": articles, "count": len(articles)}), 200


@app.get("/api/settings")
def api_get_settings():
    rows = SiteSetting.query.all()
    data = {row.key: row.value for row in rows}
    return jsonify({"settings": data}), 200


# -----------------------------------------------------------------------------
# ADMIN AUTHENTICATION & PROTECTED MANAGEMENT ROUTES
# -----------------------------------------------------------------------------
@app.post("/api/admin/login")
def api_admin_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400

    user = User.query.filter_by(email=email).first()
    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid email or password"}), 401

    if (user.role or "").lower() != "admin":
        return jsonify({"error": "Access denied: Admin account required", "code": 403}), 403

    login_user(AuthUser(user))
    token = create_jwt_token(user)

    resp = make_response(
        jsonify(
            {
                "message": "Authenticated as Estate Admin",
                "token": token,
                "user": user.to_dict(),
            }
        ),
        200,
    )
    is_https = request.is_secure or request.headers.get("X-Forwarded-Proto", "").lower() == "https"
    resp.set_cookie(
        "auth_token",
        token,
        httponly=True,
        samesite="None" if is_https else "Lax",
        secure=is_https,
        max_age=86400,
    )
    return resp


@app.post("/api/admin/logout")
def api_admin_logout():
    logout_user()
    resp = make_response(jsonify({"message": "Logged out"}), 200)
    resp.delete_cookie("auth_token")
    return resp


@app.get("/api/admin/stats")
@admin_required
def api_admin_stats():
    return jsonify(
        {
            "stats": {
                "total_products": Product.query.count(),
                "total_articles": Article.query.count(),
                "total_pages": Page.query.count(),
                "total_users": User.query.count(),
            },
            "users": [u.to_dict() for u in User.query.order_by(User.id.asc()).all()],
        }
    ), 200


@app.post("/api/admin/products")
@admin_required
def api_create_product():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    page_slug = (data.get("page_slug") or "liquid-gold").strip().lower().replace("_", "-")
    if not title:
        return jsonify({"error": "Product title is required"}), 400
    if not Page.query.filter_by(slug=page_slug).first():
        return jsonify({"error": f"Target page '{page_slug}' does not exist"}), 400

    product = Product(
        page_slug=page_slug,
        title=title,
        description=(data.get("description") or "").strip(),
        price=float(data.get("price") or 0.0),
        image_url=(
            data.get("image_url")
            or "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=900&q=85"
        ).strip(),
        category=(data.get("category") or "Reserve").strip(),
        is_featured=bool(data.get("is_featured", False)),
        is_published=bool(data.get("is_published", True)),
        stock=int(data.get("stock") if data.get("stock") is not None else 50),
    )
    db.session.add(product)
    db.session.commit()
    return jsonify({"message": f"Product added to {page_slug} successfully", "product": product.to_dict()}), 201


@app.put("/api/admin/products/<int:product_id>")
@admin_required
def api_update_product(product_id):
    product = db.session.get(Product, product_id)
    if not product:
        return jsonify({"error": "Product not found"}), 404

    data = request.get_json(silent=True) or {}
    if "page_slug" in data:
        new_slug = str(data["page_slug"]).strip().lower().replace("_", "-")
        if not Page.query.filter_by(slug=new_slug).first():
            return jsonify({"error": f"Target page '{new_slug}' does not exist"}), 400
        product.page_slug = new_slug
    if "title" in data and str(data["title"]).strip():
        product.title = str(data["title"]).strip()
    if "description" in data:
        product.description = str(data["description"]).strip()
    if "price" in data:
        product.price = float(data["price"])
    if "image_url" in data and str(data["image_url"]).strip():
        product.image_url = str(data["image_url"]).strip()
    if "category" in data and str(data["category"]).strip():
        product.category = str(data["category"]).strip()
    if "is_featured" in data:
        product.is_featured = bool(data["is_featured"])
    if "is_published" in data:
        product.is_published = bool(data["is_published"])
    if "stock" in data:
        product.stock = int(data["stock"])

    product.updated_at = datetime.now(timezone.utc)
    db.session.commit()
    return jsonify({"message": "Product updated successfully", "product": product.to_dict()}), 200


@app.delete("/api/admin/products/<int:product_id>")
@admin_required
def api_delete_product(product_id):
    product = db.session.get(Product, product_id)
    if not product:
        return jsonify({"error": "Product not found"}), 404
    db.session.delete(product)
    db.session.commit()
    return jsonify({"message": "Product deleted successfully"}), 200


@app.post("/api/admin/articles")
@admin_required
def api_create_article():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    if not title:
        return jsonify({"error": "Article title is required"}), 400

    page_slug = (data.get("page_slug") or "culinary-journal").strip().lower().replace("_", "-")
    if not Page.query.filter_by(slug=page_slug).first():
        return jsonify({"error": f"Target page '{page_slug}' does not exist"}), 400

    article = Article(
        page_slug=page_slug,
        author_id=request.admin_user.id,
        title=title,
        excerpt=(data.get("excerpt") or "").strip(),
        content=(data.get("content") or "").strip(),
        cover_image=(
            data.get("cover_image")
            or "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=900&q=85"
        ).strip(),
        author=(data.get("author") or request.admin_user.full_name or "Estate Master").strip(),
        is_published=bool(data.get("is_published", True)),
    )
    db.session.add(article)
    db.session.commit()
    return jsonify({"message": "Article created successfully", "article": article.to_dict()}), 201


@app.put("/api/admin/articles/<int:article_id>")
@admin_required
def api_update_article(article_id):
    article = db.session.get(Article, article_id)
    if not article:
        return jsonify({"error": "Article not found"}), 404

    data = request.get_json(silent=True) or {}
    if "title" in data and str(data["title"]).strip():
        article.title = str(data["title"]).strip()
    if "excerpt" in data:
        article.excerpt = str(data["excerpt"]).strip()
    if "content" in data:
        article.content = str(data["content"]).strip()
    if "cover_image" in data and str(data["cover_image"]).strip():
        article.cover_image = str(data["cover_image"]).strip()
    if "author" in data and str(data["author"]).strip():
        article.author = str(data["author"]).strip()
    if "page_slug" in data and str(data["page_slug"]).strip():
        new_slug = str(data["page_slug"]).strip().lower().replace("_", "-")
        if not Page.query.filter_by(slug=new_slug).first():
            return jsonify({"error": f"Target page '{new_slug}' does not exist"}), 400
        article.page_slug = new_slug
    if "is_published" in data:
        article.is_published = bool(data["is_published"])

    db.session.commit()
    return jsonify({"message": "Article updated successfully", "article": article.to_dict()}), 200


@app.delete("/api/admin/articles/<int:article_id>")
@admin_required
def api_delete_article(article_id):
    article = db.session.get(Article, article_id)
    if not article:
        return jsonify({"error": "Article not found"}), 404
    db.session.delete(article)
    db.session.commit()
    return jsonify({"message": "Article deleted successfully"}), 200


@app.post("/api/admin/pages/<slug>")
@admin_required
def api_update_page(slug):
    normalized = slug.lower().replace(".html", "").replace("_", "-")
    page = Page.query.filter_by(slug=normalized).first()
    if not page:
        return jsonify({"error": f"Page '{slug}' not found"}), 404

    data = request.get_json(silent=True) or {}
    if "title" in data and str(data["title"]).strip():
        page.title = str(data["title"]).strip()
    if "nav_label" in data and str(data["nav_label"]).strip():
        page.nav_label = str(data["nav_label"]).strip()
    if "hero_title" in data and str(data["hero_title"]).strip():
        page.hero_title = str(data["hero_title"]).strip()
    if "hero_subtitle" in data:
        page.hero_subtitle = str(data["hero_subtitle"]).strip()
    if "hero_image" in data and str(data["hero_image"]).strip():
        page.hero_image = str(data["hero_image"]).strip()
    if "content" in data:
        page.content = str(data["content"]).strip()
    if "meta_description" in data:
        page.meta_description = str(data["meta_description"]).strip()
    if "is_active" in data:
        page.is_active = bool(data["is_active"])

    db.session.commit()
    return jsonify({"message": f"Page '{page.slug}' updated successfully", "page": page.to_dict()}), 200


@app.post("/api/admin/settings")
@admin_required
def api_update_settings():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict) or not data:
        return jsonify({"error": "Settings object required"}), 400

    updated = {}
    for key, val in data.items():
        clean_key = str(key).strip()
        if not clean_key:
            continue
        row = SiteSetting.query.filter_by(key=clean_key).first()
        if row:
            row.value = str(val)
        else:
            row = SiteSetting(key=clean_key, value=str(val))
            db.session.add(row)
        updated[clean_key] = str(val)

    db.session.commit()
    return jsonify({"message": "Site settings saved", "settings": updated}), 200


@app.post("/api/admin/upload")
@admin_required
def api_upload_image():
    if "file" not in request.files:
        return jsonify({"error": "No file part provided"}), 400
    file = request.files["file"]
    if not file.filename:
        return jsonify({"error": "Empty filename"}), 400
    if not allowed_file(file.filename):
        return jsonify({"error": "Unsupported image format. Use png, jpg, jpeg, webp, or gif"}), 400

    cleaned = secure_filename(file.filename)
    ext = cleaned.rsplit(".", 1)[1].lower() if "." in cleaned else file.filename.rsplit(".", 1)[1].lower()
    unique_name = f"{uuid.uuid4().hex}.{ext}"
    save_path = os.path.join(UPLOAD_DIR, unique_name)
    file.save(save_path)
    url = f"/static/uploads/{unique_name}"
    return jsonify({"message": "Image uploaded successfully", "url": url}), 201


# -----------------------------------------------------------------------------
# ERROR HANDLERS
# -----------------------------------------------------------------------------
@app.errorhandler(400)
def bad_request(err):
    return jsonify({"error": "Bad request", "details": str(err)}), 400


@app.errorhandler(403)
def forbidden(err):
    return jsonify({"error": "Forbidden", "code": 403}), 403


@app.errorhandler(404)
def not_found(err):
    return jsonify({"error": "Resource not found", "code": 404}), 404


@app.errorhandler(500)
def server_error(err):
    db.session.rollback()
    return jsonify({"error": "Internal server error", "code": 500}), 500


with app.app_context():
    db.create_all()
    seed_database(ADMIN_EMAIL, ADMIN_PASSWORD)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=True)