"""Tests for object key validation (dot-segment / traversal rejection)."""

import asyncio
from unittest.mock import MagicMock

import pytest

from s3strata import (
    FileManager,
    ObjectStoreService,
    S3StrataConfig,
    StorageTier,
    UnsafeKeyError,
    UploadOptions,
    assert_safe_key_path,
)

PROBE = "../../../public/evil.html"

BAD = [
    "a/./b",
    "a/../b",
    "..",
    ".",
    "../x",
    "x/..",
    "/etc/passwd",
    "a\\b",
    "..\\..\\x",
    "a\x00b",
    "a\nb",
    "a\x7fb",
    "a\x85b",
    "a//b",
    "a/",
    "",
    "a/%2e%2e/b",
    "a/%2E%2E/b",
    "a%2f..%2fb",
    "a/%252e%252e/b",
    "a%00b",
    "a%5cb",
    "%2fetc",
    PROBE,
    f"0b0f7c1e-4f6a-4b53-8c7e-1f2a3b4c5d6e-{PROBE}",
]

GOOD = [
    "file.pdf",
    "uuid-report.v2.pdf",
    "a/b/c.txt",
    "..hidden",
    "name..ext",
    "a/.hidden/b",
    "100%.pdf",
    "50%25.pdf",
    "ไฟล์.pdf",
    "a b.txt",
    "u-..",
]


@pytest.mark.parametrize("value", BAD)
def test_rejects(value):
    with pytest.raises(UnsafeKeyError):
        assert_safe_key_path(value)


@pytest.mark.parametrize("value", GOOD)
def test_accepts(value):
    assert_safe_key_path(value)


def _config() -> S3StrataConfig:
    return S3StrataConfig(
        endpoint="127.0.0.1",
        port=9,
        use_ssl=False,
        access_key="k",
        secret_key="s",
        hot_bucket="hot-bucket",
        cold_bucket="cold-bucket",
        # explicit: shared-mode hot prefixes have no "private"/"public" default
        public_hot_prefix="public",
        private_hot_prefix="private",
    )


class _Adapter:
    def __init__(self):
        self.created = []

    async def create(self, **kwargs):
        self.created.append(kwargs)
        return kwargs


def _manager():
    adapter = _Adapter()
    manager = FileManager(_config(), adapter)
    client = MagicMock()
    manager.objectstore.hot_client = client
    manager.objectstore.cold_client = client
    return manager, adapter, client


def test_upload_rejects_probe_filename_and_sends_nothing():
    manager, adapter, client = _manager()
    with pytest.raises(UnsafeKeyError):
        asyncio.run(manager.upload(b"<script>1</script>", UploadOptions(filename=PROBE)))
    client.put_object.assert_not_called()
    assert adapter.created == []


def test_upload_rejects_traversing_path_suffix():
    manager, _, client = _manager()
    opts = UploadOptions(filename="x.html", path_suffix="u-../../../public/evil.html")
    with pytest.raises(UnsafeKeyError):
        asyncio.run(manager.upload(b"x", opts))
    client.put_object.assert_not_called()


def test_upload_normal_file_still_works():
    manager, adapter, client = _manager()
    asyncio.run(manager.upload(b"ok", UploadOptions(filename="report.pdf")))
    client.put_object.assert_called_once()
    key = client.put_object.call_args.kwargs["Key"]
    assert key.startswith("private/") and key.endswith("-report.pdf")
    assert adapter.created[0]["path"] == key


def test_objectstore_refuses_traversing_keys_on_every_operation():
    store = ObjectStoreService(_config())
    client = MagicMock()
    store.hot_client = client
    store.cold_client = client
    key = f"private/u-{PROBE}"
    hot, cold = StorageTier.HOT, StorageTier.COLD
    with pytest.raises(UnsafeKeyError):
        asyncio.run(store.upload(hot, key, b"x"))
    with pytest.raises(UnsafeKeyError):
        asyncio.run(store.download(hot, key))
    with pytest.raises(UnsafeKeyError):
        asyncio.run(store.delete(hot, key))
    with pytest.raises(UnsafeKeyError):
        asyncio.run(store.exists(hot, key))
    with pytest.raises(UnsafeKeyError):
        asyncio.run(store.get_presigned_url(hot, key, 60))
    with pytest.raises(UnsafeKeyError):
        store.get_public_url(hot, key)
    with pytest.raises(UnsafeKeyError):
        asyncio.run(store.move(hot, "private/ok", cold, key))
    assert client.mock_calls == []
