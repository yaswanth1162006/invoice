"""Automatic expense categorization into the 8 standard InvoicePilot categories."""

from __future__ import annotations

from typing import Any

from schemas import EXPENSE_CATEGORIES

_CATEGORY_KEYWORDS: dict[str, tuple[str, ...]] = {
    "Food": (
        "restaurant",
        "cafe",
        "coffee",
        "swiggy",
        "zomato",
        "bakery",
        "pizza",
        "burger",
        "dining",
        "meal",
        "lunch",
        "dinner",
        "breakfast",
        "grocery",
        "supermarket",
        "food",
        "beverages",
        "tea",
        "catering",
        "kitchen",
        "bistro",
        "dominos",
        "starbucks",
        "mcdonald",
        "kfc",
    ),
    "Travel": (
        "uber",
        "ola",
        "rapido",
        "airline",
        "indigo",
        "air india",
        "vistara",
        "spicejet",
        "irctc",
        "rail",
        "flight",
        "hotel",
        "oyo",
        "makemytrip",
        "goibibo",
        "cleartrip",
        "cab",
        "taxi",
        "petrol",
        "diesel",
        "fuel",
        "toll",
        "parking",
        "transit",
        "metro",
        "travel",
        "lodging",
        "delhivery",
        "freight",
        "courier",
        "logistics",
    ),
    "Medical": (
        "pharmacy",
        "medical",
        "hospital",
        "clinic",
        "apollo",
        "medplus",
        "1mg",
        "pharmeasy",
        "netmeds",
        "doctor",
        "diagnostic",
        "pathology",
        "lab",
        "health",
        "medicine",
        "tablet",
        "capsule",
        "dental",
        "optical",
        "chemist",
    ),
    "Utilities": (
        "electricity",
        "power",
        "bescom",
        "tata power",
        "adani electricity",
        "water",
        "gas",
        "broadband",
        "internet",
        "fiber",
        "airtel",
        "jio",
        "vi ",
        "vodafone",
        "bsnl",
        "telecom",
        "mobile recharge",
        "utility",
        "utilities",
        "bill",
        "aws",
        "amazon web services",
        "azure",
        "google cloud",
        "hosting",
    ),
    "Office expenses": (
        "office",
        "stationery",
        "staples",
        "paper",
        "printer",
        "toner",
        "ink",
        "desk",
        "chair",
        "ergonomic",
        "software",
        "saas",
        "zoho",
        "freshworks",
        "microsoft",
        "adobe",
        "slack",
        "zoom",
        "notion",
        "github",
        "legal",
        "advisory",
        "accounting",
        "audit",
        "retainer",
        "consulting",
        "laptop",
        "keyboard",
        "monitor",
    ),
    "Education": (
        "university",
        "college",
        "school",
        "tuition",
        "course",
        "udemy",
        "coursera",
        "edx",
        "bootcamp",
        "training",
        "certification",
        "exam",
        "book",
        "textbook",
        "academy",
        "institute",
        "education",
        "workshop",
        "seminar",
        "tuition fee",
    ),
    "Shopping": (
        "amazon",
        "flipkart",
        "myntra",
        "ajio",
        "retail",
        "store",
        "mart",
        "mall",
        "apparel",
        "clothing",
        "fashion",
        "shoes",
        "electronics",
        "croma",
        "reliance digital",
        "ikea",
        "furniture",
        "decathlon",
        "shopping",
        "gift",
    ),
}

_LEGACY_MAP: dict[str, str] = {
    "cloud & infrastructure": "Utilities",
    "utilities & telecom": "Utilities",
    "software & saas": "Office expenses",
    "office supplies": "Office expenses",
    "professional services": "Office expenses",
    "logistics & freight": "Travel",
    "marketing & events": "Other",
}


def normalize_category(raw_category: str | None) -> str | None:
    """Normalize an explicit category string into one of the standard 8 categories."""
    if not raw_category or not isinstance(raw_category, str):
        return None
    cleaned = raw_category.strip()
    if not cleaned:
        return None
    for standard in EXPENSE_CATEGORIES:
        if cleaned.lower() == standard.lower():
            return standard
    mapped = _LEGACY_MAP.get(cleaned.lower())
    if mapped:
        return mapped
    return None


def categorize_receipt(
    *,
    vendor_name: str | None = None,
    line_items: list[dict[str, Any]] | None = None,
    ocr_text: str | None = None,
    hint_category: str | None = None,
) -> str:
    """Classify a receipt/invoice deterministically using vendor, items, and OCR text."""
    normalized_hint = normalize_category(hint_category)
    if normalized_hint and normalized_hint != "Other":
        return normalized_hint

    parts: list[str] = [vendor_name or "", ocr_text or ""]
    for item in line_items or []:
        if isinstance(item, dict):
            parts.append(str(item.get("description") or item.get("name") or ""))
    haystack = " ".join(parts).lower()

    best_category = "Other"
    best_score = 0
    for category, keywords in _CATEGORY_KEYWORDS.items():
        score = sum(1 for kw in keywords if kw in haystack)
        if score > best_score:
            best_score = score
            best_category = category

    if best_score > 0:
        return best_category
    if normalized_hint:
        return normalized_hint
    return "Other"
