"""Tests for shared-endpoint tier config resolution."""

from s3strata import FileVisibility, S3StrataConfig, StorageTier, get_path_prefix, get_tier_config


def _shared(**kwargs) -> S3StrataConfig:
    return S3StrataConfig(
        endpoint="s3.example.com",
        access_key="k",
        secret_key="s",
        hot_bucket="hot",
        cold_bucket="cold",
        **kwargs,
    )


def test_shared_config_defaults_prefixes_for_both_tiers():
    config = _shared()
    for tier in (StorageTier.HOT, StorageTier.COLD):
        assert get_path_prefix(config, tier, FileVisibility.PUBLIC) == "public"
        assert get_path_prefix(config, tier, FileVisibility.PRIVATE) == "private"


def test_shared_config_honours_explicit_prefixes():
    config = _shared(
        public_hot_prefix="pub-hot",
        private_hot_prefix="priv-hot",
        public_cold_prefix="pub-cold",
        private_cold_prefix="priv-cold",
    )
    hot = get_tier_config(config, StorageTier.HOT)
    cold = get_tier_config(config, StorageTier.COLD)
    assert (hot.public_prefix, hot.private_prefix) == ("pub-hot", "priv-hot")
    assert (cold.public_prefix, cold.private_prefix) == ("pub-cold", "priv-cold")
