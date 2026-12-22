"""Print the endpoint index for API_CONTRACT.md from the running app (single source of truth).

    cd Backend && DATABASE_URL=... python scripts/gen_endpoint_index.py > /tmp/index.md

The block between the ENDPOINT-INDEX markers in API_CONTRACT.md must equal this output
(tests/test_docs_in_sync.py checks it).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

PUBLIC = ("/", "/health", "/db-check", "/privacy", "/terms", "/delete-account", "/v1/ready", "/v1/auth/config", "/v1/auth/google", "/v1/auth/login",
          "/v1/auth/signup", "/v1/auth/verify-email", "/v1/auth/resend-code", "/v1/auth/refresh",
          "/v1/auth/logout", "/v1/auth/password/forgot", "/v1/auth/password/reset", "/v1/auth/phone/start",
          "/v1/auth/phone/verify", "/v1/auth/phone/recovery", "/v1/auth/phone/second-factor",
          "/v1/auth/phone/second-factor/send-code")


def is_public(path: str) -> bool:
    return (path in PUBLIC or path.startswith(("/j/", "/s/", "/v1/attachments/file/", "/v1/exports/",
                                               "/v1/reports/download/", "/v1/maya/warmup", "/docs", "/redoc",
                                               "/openapi")))


def render() -> str:
    import main

    spec = main.app.openapi()
    rows = []
    for path, ops in spec["paths"].items():
        for method in ops:
            if method.lower() in ("get", "post", "put", "patch", "delete"):
                rows.append((path, method.upper()))
    order = {"GET": 0, "POST": 1, "PUT": 2, "PATCH": 3, "DELETE": 4}
    rows.sort(key=lambda r: (r[0], order[r[1]]))
    out = ["| Method | Path | Login |", "|---|---|---|"]
    for path, method in rows:
        out.append(f"| {method} | `{path}` | {'public' if is_public(path) else 'bearer'} |")
    return "\n".join(out)


if __name__ == "__main__":
    print(render())
