"""Shopping / Smart Cart was removed on the owner's request (19 Dec 2026); its tables are kept."""
from sqlalchemy import inspect

from connections import engine


def test_cart_and_product_endpoints_are_gone(user):
    for path in ("/v1/carts", "/v1/products/8901234567890", "/v1/products/mine", "/v1/carts/history/products"):
        assert user.c.get(path, headers=user.headers).status_code == 404, path


def test_cart_tables_are_kept_so_old_rows_survive():
    names = set(inspect(engine).get_table_names())
    assert {"carts", "cart_items", "user_products", "price_history"} <= names
