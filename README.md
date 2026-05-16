# AI Powered Smart Trip Planner

A full-stack resume project that generates personalized travel itineraries from a user's destination, budget, duration, interests, and travel pace.

The app integrates public external APIs for real-time weather, places, geocoding, and travel-time estimates, then applies schedule optimization logic to build efficient day-wise travel plans.

## Features

- Personalized itinerary generation by location, budget, trip duration, interests, and pace
- Real-time weather using Open-Meteo
- Location lookup using OpenStreetMap Nominatim
- Nearby attractions and food spots using OpenStreetMap Overpass
- Travel time and route estimates using OSRM
- Smart optimization logic for grouping places by day, travel efficiency, weather suitability, estimated cost, and user interests
- React frontend with responsive UI
- Node.js and Express backend API
- Local fallback data so the demo still works if public APIs are unavailable

## Tech Stack

- Frontend: React, Vite, CSS
- Backend option 1: Node.js, Express
- Backend option 2: ASP.NET Core Web API, .NET 8
- APIs: Open-Meteo, Nominatim, Overpass, OSRM

## Project Structure

```text
.
├── backend
│   ├── package.json
│   └── src
│       ├── data
│       ├── services
│       ├── utils
│       └── server.js
├── dotnet-backend
│   ├── SmartTripPlanner.Api.csproj
│   ├── Program.cs
│   ├── Models
│   └── Services
├── frontend
│   ├── package.json
│   ├── index.html
│   └── src
│       ├── App.jsx
│       ├── main.jsx
│       └── styles.css
├── scripts
│   └── dev.mjs
└── README.md
```

## Run Locally

### Prerequisites

Install these on your local system:

- Git: https://git-scm.com/downloads
- Node.js LTS, version 20 or newer: https://nodejs.org/
- npm, which is installed automatically with Node.js
- .NET 8 SDK: https://dotnet.microsoft.com/download/dotnet/8.0
- A code editor such as VS Code

Check installation:

```bash
git --version
node --version
npm --version
dotnet --version
```

### After Cloning The Project

Clone the repository:

```bash
git clone https://github.com/TanveerSinghKh/AI-Powered-smart-trip-planner.git
cd AI-Powered-smart-trip-planner
```

Install dependencies:

```bash
npm run install:all
```

Optional backend environment file:

```bash
copy backend\.env.example backend\.env
```

Start backend and frontend together:

```bash
npm run dev
```

To run the .NET backend with the same React frontend:

```bash
npm run install:all
npm run install:dotnet
npm run dev:dotnet
```

Open the frontend:

```text
http://localhost:5173
```

Backend health check:

```text
http://localhost:5000/api/health
```

.NET backend root page:

```text
http://localhost:5000
```

## Push This Project To A New GitHub Repository

If the online GitHub repository is empty, run these commands from the project folder:

```bash
git remote add origin https://github.com/TanveerSinghKh/AI-Powered-smart-trip-planner.git
git branch -M main
git push -u origin main
```

If Git asks for login, sign in with Git Credential Manager or use a GitHub personal access token.

## API Endpoints

### `POST /api/plan`

Request body:

```json
{
  "destination": "Jaipur",
  "budget": 30000,
  "duration": 4,
  "startDate": "2026-06-10",
  "travelers": 2,
  "pace": "balanced",
  "interests": ["culture", "food", "shopping"]
}
```

Response:

```json
{
  "destination": {
    "name": "Jaipur",
    "latitude": 26.91,
    "longitude": 75.78
  },
  "summary": {
    "dailyBudget": 7500,
    "estimatedTotal": 28400,
    "confidence": "high"
  },
  "itinerary": [
    {
      "day": 1,
      "theme": "Culture and local food",
      "weather": "Clear, 31°C",
      "stops": []
    }
  ]
}
```

## How To Explain This Project In A Resume

**AI Powered Smart Trip Planner**  
Built a full-stack travel planning app that generates optimized itineraries from user preferences such as location, budget, duration, interests, and pace. Integrated public APIs for weather, geocoding, places, and routing, and implemented backend logic for ranking attractions, estimating costs, and arranging efficient daily schedules.

## Future Enhancements

- Add login and saved trips
- Add map visualization
- Add hotel and flight APIs
- Add OpenAI integration for conversational trip refinement
- Add database persistence with MongoDB or PostgreSQL
