import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CloudSun,
  IndianRupee,
  Loader2,
  MapPin,
  Plane,
  Route,
  Sparkles,
  Users
} from "lucide-react";
import React, { useMemo, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const interestOptions = [
  "culture",
  "history",
  "nature",
  "food",
  "shopping",
  "adventure",
  "relaxation",
  "nightlife"
];

const defaultForm = {
  destination: "Jaipur",
  budget: 30000,
  duration: 4,
  startDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
  travelers: 2,
  pace: "balanced",
  interests: ["culture", "food", "shopping"]
};

export default function App() {
  const [form, setForm] = useState(defaultForm);
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const budgetPerPerson = useMemo(() => {
    return Math.round(Number(form.budget || 0) / Math.max(Number(form.travelers || 1), 1));
  }, [form.budget, form.travelers]);

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function toggleInterest(interest) {
    setForm((current) => {
      const exists = current.interests.includes(interest);
      const interests = exists
        ? current.interests.filter((item) => item !== interest)
        : [...current.interests, interest];
      return {
        ...current,
        interests: interests.length ? interests : ["culture"]
      };
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setPlan(null);

    try {
      const response = await fetch(`${API_URL}/api/plan`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          ...form,
          budget: Number(form.budget),
          duration: Number(form.duration),
          travelers: Number(form.travelers)
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Could not generate itinerary.");
      }

      setPlan(data);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="planner-hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <Sparkles size={16} />
            AI itinerary engine
          </div>
          <h1>AI Powered Smart Trip Planner</h1>
          <p>
            Generate efficient, personalized travel schedules using real weather, places,
            routing data, budget fit, and your travel style.
          </p>
          <div className="hero-stats" aria-label="Project highlights">
            <span><CloudSun size={18} /> Live weather</span>
            <span><Route size={18} /> Route optimized</span>
            <span><MapPin size={18} /> Local places</span>
          </div>
        </div>
        <div className="route-visual" aria-hidden="true">
          <div className="map-card">
            <div className="route-line" />
            <span className="pin pin-one" />
            <span className="pin pin-two" />
            <span className="pin pin-three" />
            <span className="pin pin-four" />
            <div className="weather-chip">29C · clear</div>
            <div className="distance-chip">18 min</div>
          </div>
        </div>
      </section>

      <section className="workspace-grid">
        <form className="planner-panel" onSubmit={handleSubmit}>
          <PanelHeader
            icon={<Plane size={20} />}
            title="Trip Preferences"
            subtitle="Tune the inputs and generate a dynamic itinerary."
          />

          <label className="field">
            <span><MapPin size={16} /> Destination</span>
            <input
              value={form.destination}
              onChange={(event) => updateField("destination", event.target.value)}
              placeholder="Enter city or destination"
            />
          </label>

          <div className="field-row">
            <label className="field">
              <span><IndianRupee size={16} /> Total budget</span>
              <input
                type="number"
                min="1000"
                value={form.budget}
                onChange={(event) => updateField("budget", event.target.value)}
              />
            </label>

            <label className="field">
              <span><CalendarDays size={16} /> Days</span>
              <input
                type="number"
                min="1"
                max="10"
                value={form.duration}
                onChange={(event) => updateField("duration", event.target.value)}
              />
            </label>
          </div>

          <div className="field-row">
            <label className="field">
              <span><CalendarDays size={16} /> Start date</span>
              <input
                type="date"
                value={form.startDate}
                onChange={(event) => updateField("startDate", event.target.value)}
              />
            </label>

            <label className="field">
              <span><Users size={16} /> Travelers</span>
              <input
                type="number"
                min="1"
                value={form.travelers}
                onChange={(event) => updateField("travelers", event.target.value)}
              />
            </label>
          </div>

          <div className="field">
            <span><Clock3 size={16} /> Travel pace</span>
            <div className="segmented">
              {["relaxed", "balanced", "packed"].map((pace) => (
                <button
                  type="button"
                  key={pace}
                  className={form.pace === pace ? "active" : ""}
                  onClick={() => updateField("pace", pace)}
                >
                  {pace}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span><Sparkles size={16} /> Interests</span>
            <div className="interest-grid">
              {interestOptions.map((interest) => (
                <button
                  type="button"
                  key={interest}
                  className={form.interests.includes(interest) ? "selected" : ""}
                  onClick={() => toggleInterest(interest)}
                >
                  {interest}
                </button>
              ))}
            </div>
          </div>

          <div className="budget-note">
            <span>Approx. budget per traveler</span>
            <strong>₹{budgetPerPerson.toLocaleString("en-IN")}</strong>
          </div>

          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? <Loader2 className="spin" size={18} /> : <Sparkles size={18} />}
            {loading ? "Generating plan..." : "Generate Smart Itinerary"}
          </button>
        </form>

        <section className="results-panel">
          {!plan && !error && !loading && <EmptyState />}
          {loading && <LoadingState />}
          {error && <ErrorState message={error} />}
          {plan && <TripResults plan={plan} />}
        </section>
      </section>
    </main>
  );
}

function PanelHeader({ icon, title, subtitle }) {
  return (
    <div className="panel-header">
      <div className="panel-icon">{icon}</div>
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Route size={34} /></div>
      <h2>Your optimized trip appears here</h2>
      <p>Try the sample Jaipur plan or enter any destination to generate a day-wise schedule.</p>
      <div className="sample-lines">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="loading-state">
      <Loader2 className="spin" size={36} />
      <h2>Checking weather, places and routes</h2>
      <p>The backend is ranking stops and arranging them into an efficient schedule.</p>
    </div>
  );
}

function ErrorState({ message }) {
  return (
    <div className="error-state">
      <AlertCircle size={34} />
      <h2>Could not generate plan</h2>
      <p>{message}</p>
    </div>
  );
}

function TripResults({ plan }) {
  return (
    <div className="trip-results">
      <div className="result-topline">
        <div>
          <span className="eyebrow compact"><CheckCircle2 size={15} /> Plan ready</span>
          <h2>{plan.destination.name}</h2>
          <p>{plan.destination.country || "Personalized travel plan"}</p>
        </div>
        <div className="confidence">{plan.summary.confidence} confidence</div>
      </div>

      <div className="metric-grid">
        <Metric label="Estimated spend" value={`₹${plan.summary.estimatedTotal.toLocaleString("en-IN")}`} />
        <Metric label="Daily budget" value={`₹${plan.summary.dailyBudget.toLocaleString("en-IN")}`} />
        <Metric label="Stops" value={plan.summary.totalStops} />
        <Metric label="Pace" value={plan.summary.pace} />
      </div>

      {plan.warnings.length > 0 && (
        <div className="warning-box">
          {plan.warnings.map((warning) => (
            <p key={warning}><AlertCircle size={16} /> {warning}</p>
          ))}
        </div>
      )}

      <div className="day-list">
        {plan.itinerary.map((day) => (
          <article className="day-card" key={day.day}>
            <header>
              <div>
                <span>Day {day.day} · {day.date}</span>
                <h3>{day.theme}</h3>
              </div>
              <div className="weather-pill"><CloudSun size={16} /> {day.weather}</div>
            </header>

            <div className="stop-list">
              {day.stops.map((stop) => (
                <div className="stop-item" key={stop.id}>
                  <div className="time-block">
                    <strong>{stop.startTime}</strong>
                    <span>{stop.endTime}</span>
                  </div>
                  <div className="stop-content">
                    <div className="stop-title-row">
                      <h4>{stop.name}</h4>
                      <span>₹{stop.estimatedCost.toLocaleString("en-IN")}</span>
                    </div>
                    <p>{stop.whyRecommended}</p>
                    <div className="stop-meta">
                      <span><Route size={14} /> {stop.travelFromPrevious}</span>
                      <span><CloudSun size={14} /> {stop.weatherTip}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>

      {plan.recommendations.length > 0 && (
        <div className="recommendations">
          <h3>Smart recommendations</h3>
          {plan.recommendations.map((item) => (
            <p key={item}><Sparkles size={16} /> {item}</p>
          ))}
        </div>
      )}

      <div className="sources">
        <span>External APIs</span>
        {plan.apiSources.map((source) => (
          <strong key={source}>{source}</strong>
        ))}
      </div>
    </div>
  );
}

function Metric({ label, value }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
