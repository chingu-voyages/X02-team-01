from collections.abc import Generator

from sqlmodel import Session, create_engine

from app.core.config import Settings, settings


def create_db_engine(config: Settings):
    """Create an engine with explicit, deployment-configurable limits."""
    return create_engine(
        config.database_url,
        pool_pre_ping=True,
        pool_size=config.db_pool_size,
        max_overflow=config.db_max_overflow,
        pool_timeout=config.db_pool_timeout,
    )


# Shared database engine
engine = create_db_engine(settings)


# Database session dependency
def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session
