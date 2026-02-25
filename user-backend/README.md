# user-backend

**Language:** Python / FastAPI

REST API backend that the frontend talks to. Handles authentication, user profiles, and serves pre-computed recommendations from PostgreSQL.

## Responsibilities

- User registration & JWT-based authentication
- CRUD on user profiles (stored in PostgreSQL)
- Serve recommendations from PostgreSQL
- Proxy mood updates to `vibe-tracker`

## Endpoints (preliminary)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/register` | Create new user |
| POST | `/auth/login` | Obtain JWT |
| GET | `/users/me` | Current user profile |
| GET | `/recommendations` | Fetch recommendations |
| POST | `/mood` | Update mood |

## Getting Started

```bash
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
