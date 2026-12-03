"""list_objects must send the same S3 parameters as before the typing refactor."""

import asyncio
from unittest.mock import MagicMock

from s3strata import ObjectStoreService, S3StrataConfig, StorageTier


def _store(client: MagicMock) -> ObjectStoreService:
    store = ObjectStoreService(
        S3StrataConfig(
            endpoint="127.0.0.1",
            access_key="k",
            secret_key="s",
            hot_bucket="hot",
            cold_bucket="cold",
        )
    )
    store.hot_client = client
    return store


def test_list_objects_without_prefix_omits_optional_params():
    client = MagicMock()
    client.list_objects_v2.return_value = {"Contents": [{"Key": "a"}], "IsTruncated": False}
    result = asyncio.run(_store(client).list_objects(StorageTier.HOT))
    assert [o.key for o in result] == ["a"]
    client.list_objects_v2.assert_called_once_with(Bucket="hot")


def test_list_objects_paginates_with_prefix_and_token():
    client = MagicMock()
    client.list_objects_v2.side_effect = [
        {"Contents": [{"Key": "p/a"}], "IsTruncated": True, "NextContinuationToken": "t1"},
        {"Contents": [{"Key": "p/b"}], "IsTruncated": False},
    ]
    result = asyncio.run(_store(client).list_objects(StorageTier.HOT, "p/"))
    assert [o.key for o in result] == ["p/a", "p/b"]
    calls = client.list_objects_v2.call_args_list
    assert calls[0].kwargs == {"Bucket": "hot", "Prefix": "p/"}
    assert calls[1].kwargs == {"Bucket": "hot", "Prefix": "p/", "ContinuationToken": "t1"}
