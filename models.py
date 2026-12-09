import os
from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash

db = SQLAlchemy()

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "database.db")


def utc_now():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(160), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="user")
    created_at = db.Column(db.DateTime, default=utc_now, nullable=False)

    articles = db.relationship(
        "Article",
        backref="author_user",
        foreign_keys="Article.author_id",
        lazy=True,
    )

    def set_password(self, plain_password: str) -> None:
        self.password_hash = generate_password_hash(plain_password)

    def check_password(self, plain_password: str) -> bool:
        return check_password_hash(self.password_hash, plain_password)

    def to_dict(self):
        return {
            "id": self.id,
            "full_name": self.full_name,
            "email": self.email,
            "role": self.role,
            "created_at": self.created_at.isoformat(),
        }


class Page(db.Model):
    __tablename__ = "pages"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(80), unique=True, nullable=False, index=True)
    route_path = db.Column(db.String(120), nullable=False)
    nav_label = db.Column(db.String(80), nullable=False)
    nav_order = db.Column(db.Integer, nullable=False, default=1)
    title = db.Column(db.String(180), nullable=False)
    hero_title = db.Column(db.String(220), nullable=False)
    hero_subtitle = db.Column(db.Text, nullable=False)
    hero_image = db.Column(db.String(400), nullable=False)
    content = db.Column(db.Text, nullable=False, default="")
    meta_description = db.Column(db.String(320), nullable=False, default="")
    is_active = db.Column(db.Boolean, default=True, nullable=False)

    products = db.relationship(
        "Product",
        backref="page",
        primaryjoin="Page.slug == foreign(Product.page_slug)",
        lazy=True,
        cascade="all, delete-orphan",
    )
    articles = db.relationship(
        "Article",
        backref="page",
        primaryjoin="Page.slug == foreign(Article.page_slug)",
        lazy=True,
        cascade="all, delete-orphan",
    )

    def to_dict(self):
        return {
            "id": self.id,
            "slug": self.slug,
            "route_path": self.route_path,
            "nav_label": self.nav_label,
            "nav_order": self.nav_order,
            "title": self.title,
            "hero_title": self.hero_title,
            "hero_subtitle": self.hero_subtitle,
            "hero_image": self.hero_image,
            "content": self.content,
            "meta_description": self.meta_description,
            "is_active": self.is_active,
        }


class Product(db.Model):
    __tablename__ = "products"

    id = db.Column(db.Integer, primary_key=True)
    page_slug = db.Column(db.String(80), db.ForeignKey("pages.slug", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(180), nullable=False)
    description = db.Column(db.Text, nullable=False)
    price = db.Column(db.Float, nullable=False, default=0.0)
    image_url = db.Column(db.String(400), nullable=False)
    category = db.Column(db.String(80), nullable=False, default="Reserve")
    is_featured = db.Column(db.Boolean, default=False, nullable=False)
    is_published = db.Column(db.Boolean, default=True, nullable=False)
    stock = db.Column(db.Integer, default=50, nullable=False)
    created_at = db.Column(db.DateTime, default=utc_now, nullable=False)
    updated_at = db.Column(db.DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "page_slug": self.page_slug,
            "title": self.title,
            "description": self.description,
            "price": round(float(self.price), 2),
            "image_url": self.image_url,
            "category": self.category,
            "is_featured": self.is_featured,
            "is_published": self.is_published,
            "stock": self.stock,
            "created_at": self.created_at.isoformat(),
            "updated_at": self.updated_at.isoformat(),
        }


class Article(db.Model):
    __tablename__ = "articles"

    id = db.Column(db.Integer, primary_key=True)
    page_slug = db.Column(db.String(80), db.ForeignKey("pages.slug", ondelete="CASCADE"), nullable=False, index=True)
    author_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    title = db.Column(db.String(200), nullable=False)
    excerpt = db.Column(db.Text, nullable=False)
    content = db.Column(db.Text, nullable=False)
    cover_image = db.Column(db.String(400), nullable=False)
    author = db.Column(db.String(120), nullable=False, default="Estate Master")
    is_published = db.Column(db.Boolean, default=True, nullable=False)
    created_at = db.Column(db.DateTime, default=utc_now, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "page_slug": self.page_slug,
            "author_id": self.author_id,
            "title": self.title,
            "excerpt": self.excerpt,
            "content": self.content,
            "cover_image": self.cover_image,
            "author": self.author,
            "is_published": self.is_published,
            "created_at": self.created_at.isoformat(),
        }


class SiteSetting(db.Model):
    __tablename__ = "site_settings"

    id = db.Column(db.Integer, primary_key=True)
    key = db.Column(db.String(100), unique=True, nullable=False, index=True)
    value = db.Column(db.Text, nullable=False)

    def to_dict(self):
        return {"id": self.id, "key": self.key, "value": self.value}


def seed_database(admin_email: str, admin_password: str) -> None:
    admin_user = User.query.filter_by(email=admin_email).first()
    if not admin_user:
        admin_user = User(full_name="Estate Master", email=admin_email, role="admin")
        admin_user.set_password(admin_password)
        db.session.add(admin_user)

    if not User.query.filter_by(email="sommelier@oilandolive.estate").first():
        patron = User(full_name="Camille Laurent", email="sommelier@oilandolive.estate", role="user")
        patron.set_password("PatronPass123!")
        db.session.add(patron)

    pages_seed = [
        {
            "slug": "home",
            "route_path": "/",
            "nav_label": "Home",
            "nav_order": 1,
            "title": "The Cellar & Harvest Provisions — Oil & Olive Estate",
            "hero_title": "The Cellar & Harvest Provisions",
            "hero_subtitle": "Limited vintage pressings, century-old monovarietals, and Andalusian pantry essentials shipped with 15°C cold-chain precision from Sierra Subbética.",
            "hero_image": "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=1200&q=85",
            "content": "Cold-extracted at 19°C within three hours of hand-picking in Priego de Córdoba. Nitrogen-sealed UV glass and opaque steel cellar tins preserve peak polyphenols.",
            "meta_description": "Single-estate Andalusian extra virgin olive oils, cold-pressed reserves, and harvest club allocations.",
            "is_active": True,
        },
        {
            "slug": "culinary-journal",
            "route_path": "/culinary-journal.html",
            "nav_label": "Culinary Journal",
            "nav_order": 2,
            "title": "Culinary Journal — Oil & Olive Estate",
            "hero_title": "Culinary Journal & Gastronomy Monographs",
            "hero_subtitle": "Chef pairings, oleochemistry notes, and seasonal tasting rituals from our Priego de Córdoba mill and partner kitchens.",
            "hero_image": "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=85",
            "content": "Explore pairing bitter high-polyphenol Picual with charred sourdough and aged Manchego, or delicate Arbequina with coastal crudo and citrus patisserie.",
            "meta_description": "Recipes, chef pairings, and harvest science in the Oil & Olive Culinary Journal.",
            "is_active": True,
        },
        {
            "slug": "early-harvest",
            "route_path": "/Early_Harvest.html",
            "nav_label": "Early Harvest",
            "nav_order": 3,
            "title": "Early Harvest — Oil & Olive Estate",
            "hero_title": "Early Harvest Green Pressings",
            "hero_subtitle": "Picked in early October while fruit is still vibrant green—yielding maximum oleocanthal, green tomato leaf aromatics, and 0.12% acidity.",
            "hero_image": "https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=1200&q=85",
            "content": "Early October fruit yields lower volume per kilo of olives but extraordinary biophenol density (650–760 mg/kg) and vibrant emerald freshness.",
            "meta_description": "Limited early-October green harvest extra virgin olive oil lots.",
            "is_active": True,
        },
        {
            "slug": "harvest-club",
            "route_path": "/Harvest-Club.html",
            "nav_label": "Harvest Club",
            "nav_order": 4,
            "title": "Harvest Club — Oil & Olive Estate",
            "hero_title": "The Harvest Club Patron Allocation",
            "hero_subtitle": "Private seasonal dispatches of numbered single-parcel bottles, lab certificates of analysis, and first-refusal vault reserves.",
            "hero_image": "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=85",
            "content": "Members receive quarterly and seasonal allocations shipped in insulated 14°C–16°C liners directly from our subterranean cellar.",
            "meta_description": "Join the Oil & Olive Harvest Club for seasonal single-grove allocations.",
            "is_active": True,
        },
        {
            "slug": "liquid-gold",
            "route_path": "/Liquid_Gold.html",
            "nav_label": "Liquid Gold",
            "nav_order": 5,
            "title": "Liquid Gold — Oil & Olive Estate",
            "hero_title": "Liquid Gold Reserve Monovarietals",
            "hero_subtitle": "Iconic Picual, Hojiblanca, and Arbequina pressings bottled under inert nitrogen in UV-shielded glass and opaque cellar tins.",
            "hero_image": "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1200&q=85",
            "content": "Every lot is verified by ISO 17025 chemical assay for low free oleic acidity and high polyphenol protection.",
            "meta_description": "Shop Liquid Gold extra virgin olive oils, reserves, and collector tins.",
            "is_active": True,
        },
        {
            "slug": "olive-groves",
            "route_path": "/Olive-Groves.html",
            "nav_label": "Olive Groves",
            "nav_order": 6,
            "title": "Olive Groves — Oil & Olive Estate",
            "hero_title": "Sierra Subbética Groves & Terroir",
            "hero_subtitle": "High-altitude karst limestone terraces between 440m and 840m in Priego de Córdoba, tended with organic and biodynamic stewardship.",
            "hero_image": "https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?auto=format&fit=crop&w=1200&q=85",
            "content": "Centenary dry-farmed trees and regenerative cover crops shape the mineral complexity and aromatic balance of each parcel.",
            "meta_description": "Discover the Andalusian olive grove parcels and terroir behind Oil & Olive.",
            "is_active": True,
        },
    ]

    for p in pages_seed:
        if not Page.query.filter_by(slug=p["slug"]).first():
            db.session.add(Page(**p))

    db.session.flush()

    if Product.query.count() == 0:
        products_seed = [
            {
                "page_slug": "liquid-gold",
                "title": "Centenario Olive Grove Coupage",
                "description": "Hand-harvested from 300-year-old limestone trees. Wild fig leaf, green walnut, and 760 mg/kg polyphenols.",
                "price": 54.00,
                "image_url": "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=900&q=85",
                "category": "Coupage Reserve",
                "is_featured": True,
                "is_published": True,
                "stock": 85,
            },
            {
                "page_slug": "liquid-gold",
                "title": "Hojiblanca Reserva Familiar",
                "description": "Crisp green apple, wild herbs, and sweet Marcona almond with a balanced, velvety warmth.",
                "price": 38.00,
                "image_url": "https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=900&q=85",
                "category": "Hojiblanca",
                "is_featured": True,
                "is_published": True,
                "stock": 210,
            },
            {
                "page_slug": "liquid-gold",
                "title": "Grand Reserve 2.5L Cellar Tin",
                "description": "Nitrogen-purged opaque steel tin engineered for 18-month kitchen and pantry freshness.",
                "price": 115.00,
                "image_url": "https://images.unsplash.com/photo-1506368249639-73a05d6f6488?auto=format&fit=crop&w=900&q=85",
                "category": "Cellar Tin",
                "is_featured": False,
                "is_published": True,
                "stock": 64,
            },
            {
                "page_slug": "early-harvest",
                "title": "Early Harvest Picual 2026",
                "description": "First-October green pressing bursting with crushed tomato leaf, raw artichoke, and peppery bite.",
                "price": 42.00,
                "image_url": "https://images.unsplash.com/photo-1615485290382-441e4d049cb5?auto=format&fit=crop&w=900&q=85",
                "category": "Picual Early",
                "is_featured": True,
                "is_published": True,
                "stock": 140,
            },
            {
                "page_slug": "early-harvest",
                "title": "Unfiltered En Rama Noviembre Press",
                "description": "Bottled straight from the decanter without cellulose filtration for lush emerald fruitiness.",
                "price": 46.00,
                "image_url": "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=85",
                "category": "En Rama",
                "is_featured": True,
                "is_published": True,
                "stock": 95,
            },
            {
                "page_slug": "early-harvest",
                "title": "Wild Rosemary & Meyer Lemon EVOO",
                "description": "Whole organic Meyer lemons and mountain rosemary cold-crushed simultaneously with green olives.",
                "price": 36.00,
                "image_url": "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=900&q=85",
                "category": "Botanical Co-Press",
                "is_featured": False,
                "is_published": True,
                "stock": 150,
            },
            {
                "page_slug": "harvest-club",
                "title": "Founder’s Harvest Allocation (Quarterly)",
                "description": "Four numbered 500ml single-parcel bottles per harvest cycle plus priority cellar tin access.",
                "price": 148.00,
                "image_url": "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=85",
                "category": "Patron Box",
                "is_featured": True,
                "is_published": True,
                "stock": 58,
            },
            {
                "page_slug": "harvest-club",
                "title": "Sommelier’s Master Cellar Chest",
                "description": "Four 500ml vintage bottles, two cobalt tasting glasses, and signed ISO 17025 lab certificates.",
                "price": 168.00,
                "image_url": "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=900&q=85",
                "category": "Collector Chest",
                "is_featured": False,
                "is_published": True,
                "stock": 40,
            },
            {
                "page_slug": "olive-groves",
                "title": "Organic Arbequina Delicata",
                "description": "Demeter & Bio certified pressing from La Cañada (440m). Ripe pear, elderflower, and silky finish.",
                "price": 34.00,
                "image_url": "https://images.unsplash.com/photo-1620706857370-e1b9770e8bb1?auto=format&fit=crop&w=900&q=85",
                "category": "Demeter Bio",
                "is_featured": True,
                "is_published": True,
                "stock": 260,
            },
            {
                "page_slug": "olive-groves",
                "title": "Sierra Orange Blossom Raw Honey",
                "description": "Unheated apiary honey harvested from hives stationed among our citrus and olive groves.",
                "price": 24.00,
                "image_url": "https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=900&q=85",
                "category": "Estate Apiary",
                "is_featured": False,
                "is_published": True,
                "stock": 180,
            },
        ]
        for prod in products_seed:
            db.session.add(Product(**prod))

    db.session.flush()

    if Article.query.count() == 0:
        author_id = admin_user.id if admin_user else None
        articles_seed = [
            {
                "page_slug": "culinary-journal",
                "author_id": author_id,
                "title": "Pairing High-Polyphenol Picual with Charred Sourdough & Manchego",
                "excerpt": "How oleocanthal warmth and green artichoke aromatics cut through rich cured sheep’s milk cheese.",
                "content": "Early-harvest Picual delivers intense phenolic pungency and bitter complexity. Warm country sourdough brushed lightly with oil creates a crisp lipid barrier before finishing with raw drops over 12-month cured Manchego.",
                "cover_image": "https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=900&q=85",
                "author": "Chef Camille Laurent",
                "is_published": True,
            },
            {
                "page_slug": "culinary-journal",
                "author_id": author_id,
                "title": "Cold Extraction Below 19.5°C: Preserving Volatile Aromatics",
                "excerpt": "Why rapid milling within three hours of harvest and argon-shielded malaxation protect delicate esters.",
                "content": "Heat accelerates oxidation and volatilizes fresh cut-grass and green-apple aromatics. By keeping paste temperatures below 19.5°C and minimizing oxygen exposure, our mill preserves both sensory vibrancy and antioxidant stability.",
                "cover_image": "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?auto=format&fit=crop&w=900&q=85",
                "author": "Dr. Mateo Valdés",
                "is_published": True,
            },
            {
                "page_slug": "culinary-journal",
                "author_id": author_id,
                "title": "Citrus & Olive Oil Cakes: Why Arbequina Excels in Patisserie",
                "excerpt": "Replacing butter with delicate Arbequina yields tender crumb structure and fragrant orchard aromatics.",
                "content": "Unlike butter, extra virgin olive oil stays liquid at room temperature, keeping citrus and almond cakes moist for days while adding subtle floral and green-pear depth.",
                "cover_image": "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=900&q=85",
                "author": "Elena Navarro",
                "is_published": True,
            },
        ]
        for art in articles_seed:
            db.session.add(Article(**art))

    settings_seed = {
        "site_name": "Oil & Olive",
        "tagline": "Estate Cold-Pressed Provisions · Sierra Subbética",
        "hero_badge": "Batch #04 Live · Acidity 0.11% – 0.14%",
        "whatsapp_number": "+34 957 700 412",
        "contact_email": "concierge@oilandolive.estate",
        "footer_text": "© 2026 Oil & Olive Estate Provisions S.L. · 14800 Priego de Córdoba, Andalusia, Spain.",
    }
    for k, v in settings_seed.items():
        if not SiteSetting.query.filter_by(key=k).first():
            db.session.add(SiteSetting(key=k, value=v))

    db.session.commit()