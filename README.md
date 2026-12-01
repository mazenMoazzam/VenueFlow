# VenueFlow

VenueFlow is a full-stack web application that lets users collaboratively plan and manage events. It combines planning, financial tracking, venue design, and team collaboration in one centralized app.

**Live site:** <https://venueflow-zo6y.onrender.com>

The live site runs on Render's free tier, so the first load after it has been idle can take 30–60 seconds.

**Built with:** HTML, CSS, and JavaScript, Node.js with Express, EJS, and PostgreSQL. Hosted on Render.

## Running locally

You need [Node.js](https://nodejs.org) and [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
npm install
cp .env.example .env
docker compose up -d
npm run dev
```

Then open <http://localhost:3000/register> to create an account.

Your local database runs in Docker and is separate from the live site's database.

### Project structure

```text
server.js       Express entry point
views/          EJS pages rendered by the server
public/         Static pages, CSS, and browser JavaScript
routes/         API and auth routes
middleware/     Login check for protected pages and APIs
db/             Postgres schema and queries
```

## Features

- Create events and invite others to help organize them
- Design customizable venue floor plans with drag-and-drop
- Manage budgets
- Assign tasks
- Create event schedules
- Record important planning decisions
