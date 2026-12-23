from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    PROJECT_NAME: str = "Couples Planner API"
    DATABASE_URL: str = "postgresql+asyncpg://neondb_owner:npg_c2lBH7MwzbNp@ep-winter-cloud-bln4moft-pooler.c-17.us-east-1.aws.neon.tech/neondb?ssl=require"
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    model_config = {
        "env_file": ".env",
        "case_sensitive": True,
        "extra": "ignore",
    }


settings = Settings()
