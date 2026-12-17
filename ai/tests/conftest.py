"""Safe defaults for mocked AI tests. These values must never be real keys."""
import os

os.environ.setdefault("GEMINI_API_KEY", "unit-test-key-not-for-network")
os.environ.setdefault("INTELLISE_INTERNAL_API_KEY", "test-internal-key")
