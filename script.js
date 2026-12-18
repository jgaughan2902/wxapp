const LOCATIONS = [
    { id: "indianapolis", name: "Indianapolis, Indiana", latitude: 39.713362, longitude: -86.281870 },
    { id: "south-bend", name: "South Bend, Indiana", latitude: 41.6764, longitude: -86.2520 },
    { id: "ypsilanti", name: "Ypsilanti, Michigan", latitude: 42.244908, longitude: -83.620278 },
];
const TEMPERATURE_UNIT = "°F";
const WIND_SPEED_UNIT = "mph";
const HUMIDITY_UNIT = "%";

const FORECAST_MODELS = [
    { id: "ncep_rrfs_conus", name: "RRFS CONUS", color: "#00ffe6", includeInMedian: true },
    { id: "ecmwf_ifs", name: "ECMWF IFS HRES", color: "#ff9f1c", includeInMedian: true },
    { id: "ncep_gfs_global", name: "GFS Global", color: "#4dabf7", includeInMedian: true },
    { id: "ncep_nbm_conus", name: "NBM Blend", color: "#d68cff", includeInMedian: false },
];

function getBaseQuery(location) {
    return {
        latitude: String(location.latitude),
        longitude: String(location.longitude),
        timezone: "auto",
        temperature_unit: "fahrenheit",
    };
}

function buildApiUrl(base, query) {
    const url = new URL(base);
    url.search = new URLSearchParams(query).toString();
    return url;
}

async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) {
        const details = await response.text();
        throw new Error(`Request failed (${response.status}): ${details}`);
    }
    return response.json();
}

async function getWeatherData(location) {
    const url = buildApiUrl("https://api.open-meteo.com/v1/forecast", {
        ...getBaseQuery(location),
        current: "temperature_2m,wind_speed_10m,wind_direction_10m,relative_humidity_2m,apparent_temperature,visibility",
        hourly: "temperature_2m,weather_code,precipitation_probability",
        wind_speed_unit: "mph",
    });

    try {
        return await fetchJson(url);
    } catch (error) {
        console.error("Unable to load current weather data:", error);
        return null;
    }
}

async function getModelForecast(model, location) {
    const url = buildApiUrl("https://api.open-meteo.com/v1/forecast", {
        ...getBaseQuery(location),
        models: model.id,
        hourly: "temperature_2m,wind_speed_10m",
        past_hours: "6",
        forecast_days: "7",
        wind_speed_unit: "mph",
    });
    const data = await fetchJson(url);
    return { model, hourly: data.hourly };
}

function formatTime(time) {
    return new Date(time).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
        hour12: true,
    });
}

function formatWindDirection(wind_direction_10m) {
    if (!Number.isFinite(wind_direction_10m)) return "—";

    const directions = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const normalized = ((wind_direction_10m % 360) + 360) % 360;

    return directions[Math.round(normalized / 22.5) % 16];
}

function formatVisiblity(visibility){

    return Math.round(visibility / 5280).toFixed(2);

}

function renderWeatherSummary(container, current, location) {
    const metrics = [
        [`${current.temperature_2m} ${TEMPERATURE_UNIT}`],
        [`${current.apparent_temperature} ${TEMPERATURE_UNIT}`],
        [`${current.relative_humidity_2m} ${HUMIDITY_UNIT}`],
        [`From the ${formatWindDirection(current.wind_direction_10m)} @ ${current.wind_speed_10m} ${WIND_SPEED_UNIT}`],
        [`${formatVisiblity(current.visibility)} Miles`],
    ];

    container.innerHTML = `
        <br>
        <h3>Current Conditions</h3>
        <h4>Last Updated: ${formatTime(current.time)}</h4>
        <article class="weather-table-card">
            <h4>Temperature: ${metrics[0]}</h4>
            <h4>Feels Like Temperature: ${metrics[1]}</h4>
            <h4>Humidity: ${metrics[2]}</h4>
            <h4>Wind Direction & Speed: ${metrics[3]}</h4>
            <h4>Visibility: ${metrics[4]}</h4>
        </article>
    `;
}

function getMedian(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (sorted.length === 0) return null;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
        ? (sorted[middle - 1] + sorted[middle]) / 2
        : sorted[middle];
}

function buildForecastTraces(modelForecasts) {
    const traces = [];
    const medianSeries = new Map();

    for (const result of modelForecasts) {
        const { model, hourly } = result;
        if (!hourly?.time || !hourly?.temperature_2m) continue;

        traces.push({
            x: hourly.time,
            y: hourly.temperature_2m,
            type: "scatter",
            mode: "lines",
            name: model.name,
            opacity: 0.38,
            line: { color: model.color, width: 1.5 },
            hovertemplate: `<b>${model.name}</b><br>%{x}<br>%{y:.1f} ${TEMPERATURE_UNIT}<extra></extra>`,
        });

        if (model.includeInMedian) {
            hourly.time.forEach((time, index) => {
                const temperature = hourly.temperature_2m[index];
                if (!Number.isFinite(temperature)) return;
                if (!medianSeries.has(time)) medianSeries.set(time, []);
                medianSeries.get(time).push(temperature);
            });
        }
    }

    const medianTimes = [...medianSeries.keys()].sort();
    traces.push({
        x: medianTimes,
        y: medianTimes.map((time) => getMedian(medianSeries.get(time))),
        type: "scatter",
        mode: "lines",
        name: "Median (RRFS + IFS + GFS)",
        opacity: 1,
        line: { color: "#ffffff", width: 3.5 },
        hovertemplate: `<b>Model median</b><br>%{x}<br>%{y:.1f} ${TEMPERATURE_UNIT}<extra></extra>`,
    });

    return traces;
}

function getWeatherCondition(code) {
    const conditions = {
        0: ["☀️", "Clear"],
        1: ["🌤️", "Mostly clear"],
        2: ["⛅", "Partly cloudy"],
        3: ["☁️", "Overcast"],
        45: ["🌫️", "Fog"],
        48: ["🌫️", "Rime fog"],
        51: ["🌦️", "Light drizzle"],
        53: ["🌦️", "Drizzle"],
        55: ["🌧️", "Dense drizzle"],
        56: ["🌧️", "Freezing drizzle"],
        57: ["🌧️", "Freezing drizzle"],
        61: ["🌧️", "Light rain"],
        63: ["🌧️", "Rain"],
        65: ["🌧️", "Heavy rain"],
        66: ["🌧️", "Freezing rain"],
        67: ["🌧️", "Heavy freezing rain"],
        71: ["🌨️", "Light snow"],
        73: ["❄️", "Snow"],
        75: ["❄️", "Heavy snow"],
        77: ["🌨️", "Snow grains"],
        80: ["🌦️", "Rain showers"],
        81: ["🌧️", "Rain showers"],
        82: ["🌧️", "Heavy showers"],
        85: ["🌨️", "Snow showers"],
        86: ["🌨️", "Heavy snow showers"],
        95: ["⛈️", "Thunderstorm"],
        96: ["⛈️", "Thunderstorm with hail"],
        99: ["⛈️", "Thunderstorm with hail"],
    };
    return conditions[code] ?? ["🌡️", "Conditions vary"];
}

function mostCommon(values) {
    const counts = new Map();
    for (const value of values) {
        if (Number.isFinite(value)) counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function formatClockTime(time) {
    return new Date(time).toLocaleTimeString([], { hour: "numeric" });
}

function buildDailyForecast(modelForecasts, currentTime, conditionHourly) {
    const hourlyByTime = new Map();
    const now = Date.parse(currentTime);

    for (const { hourly } of modelForecasts) {
        if (!hourly?.time) continue;
        hourly.time.forEach((time, index) => {
            if (Date.parse(time) < now) return;
            if (!hourlyByTime.has(time)) {
                hourlyByTime.set(time, { temperatures: [], winds: [], precipitation: [], codes: [] });
            }
            const record = hourlyByTime.get(time);
            for (const [field, key] of [
                ["temperatures", "temperature_2m"],
                ["winds", "wind_speed_10m"],
            ]) {
                const value = hourly[key]?.[index];
                if (Number.isFinite(value)) record[field].push(value);
            }
        });
    }

    if (conditionHourly?.time) {
        conditionHourly.time.forEach((time, index) => {
            if (Date.parse(time) < now || !hourlyByTime.has(time)) return;
            const values = hourlyByTime.get(time);
            const code = conditionHourly.weather_code?.[index];
            const precipitation = conditionHourly.precipitation_probability?.[index];
            if (Number.isFinite(code)) values.codes.push(code);
            if (Number.isFinite(precipitation)) values.precipitation.push(precipitation);
        });
    }

    const days = new Map();
    for (const [time, values] of hourlyByTime) {
        const date = time.slice(0, 10);
        if (!days.has(date)) days.set(date, []);
        days.get(date).push({
            time,
            temperature: getMedian(values.temperatures),
            wind: getMedian(values.winds),
            precipitation: getMedian(values.precipitation),
            code: mostCommon(values.codes),
        });
    }

    return [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, hours]) => {
        const validTemperatures = hours.filter((hour) => Number.isFinite(hour.temperature));
        if (validTemperatures.length === 0) return null;
        const high = validTemperatures.reduce((best, hour) => hour.temperature > best.temperature ? hour : best);
        const low = validTemperatures.reduce((best, hour) => hour.temperature < best.temperature ? hour : best);
        const medianWind = getMedian(hours.map((hour) => hour.wind));
        const precipitationChance = Math.max(...hours.map((hour) => hour.precipitation).filter(Number.isFinite));
        const conditionCode = mostCommon(hours.map((hour) => hour.code));
        return {
            date,
            high: high?.temperature,
            highTime: high?.time,
            low: low?.temperature,
            lowTime: low?.time,
            medianWind,
            precipitationChance: Number.isFinite(precipitationChance) ? precipitationChance : null,
            conditionCode,
        };
    }).filter((day) => day && Number.isFinite(day.high) && Number.isFinite(day.low));
}

function renderDailyForecast(container, modelForecasts, currentTime, conditionHourly) {
    const days = buildDailyForecast(modelForecasts, currentTime, conditionHourly);
    if (days.length === 0) {
        container.innerHTML = "<p>Daily forecast details are unavailable.</p>";
        return;
    }

    const cards = days.map((day, index) => {
        const [icon, description] = getWeatherCondition(day.conditionCode);
        const dayLabel = index === 0
            ? "Today"
            : new Date(`${day.date}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
        const precipitation = day.precipitationChance == null
            ? ""
            : `<p class="daily-forecast-extra">Peak precip. chance: ${Math.round(day.precipitationChance)}%</p>`;
        return `
            <article class="daily-forecast-card">
                <h3>${dayLabel}</h3>
                <div class="daily-forecast-condition" aria-label="${description}">
                    <span class="daily-forecast-icon" aria-hidden="true">${icon}</span>
                    <span>${description}</span>
                </div>
                <p><strong>High:</strong> ${day.high.toFixed(0)}° at ${formatClockTime(day.highTime)}</p>
                <p><strong>Low:</strong> ${day.low.toFixed(0)}° at ${formatClockTime(day.lowTime)}</p>
                <p><strong>Median wind:</strong> ${day.medianWind == null ? "—" : `${Math.round(day.medianWind)} ${WIND_SPEED_UNIT}`}</p>
                ${precipitation}
            </article>
        `;
    }).join("");

    container.innerHTML = `
        <h2>Daily Forecast</h2>
        <p class="daily-forecast-note">Temperature highs and lows come from the hourly multi-model median line.</p>
        <div class="daily-forecast-strip">${cards}</div>
    `;
}

function forecastRangeStart(currentTime) {
    return new Date(Date.parse(currentTime) - 12 * 60 * 60 * 1000).toISOString();
}

function forecastRangeEnd(currentTime, days) {
    return new Date(Date.parse(currentTime) + days * 24 * 60 * 60 * 1000).toISOString();
}

function createForecastRangeControl(currentTime) {
    const container = document.createElement("div");
    container.className = "forecast-range-control";
    container.style.cssText = "display:flex;align-items:center;gap:8px;margin:12px 0;color:#f8fafc;font-family:Arial,sans-serif;";
    container.innerHTML = `
        <label for="forecast-days">Show forecast:</label>
        <select id="forecast-days" aria-label="Forecast chart time range"
            style="padding:6px 8px;background:#1e293b;color:#f8fafc;border:1px solid #475569;border-radius:4px;">
            <option value="2">2 days</option>
            <option value="3">3 days</option>
            <option value="4">4 days</option>
            <option value="5">5 days</option>
            <option value="6">6 days</option>
            <option value="7" selected>7 days</option>
        </select>
    `;

    const select = container.querySelector("#forecast-days");
    select.addEventListener("change", () => {
        const days = Number(select.value);
        Plotly.relayout("temp-chart", {
            "xaxis.range": [forecastRangeStart(currentTime), forecastRangeEnd(currentTime, days)],
        });
    });

    return container;
}

function renderTemperatureChart(modelForecasts, currentTime) {
    const isMobile = window.innerWidth <= 600;
    const traces = buildForecastTraces(modelForecasts);
    const layout = {
        title: {
            text: "Temperature Forecast by Model",
            x: 0.02,
            xref: "paper",
            font: { color: "#ffffff", size: isMobile ? 16 : 20 },
        },
        autosize: true,
        height: isMobile ? 460 : 540,
        margin: { l: isMobile ? 48 : 65, r: isMobile ? 16 : 30, t: 70, b: 100 },
        paper_bgcolor: "#000000",
        plot_bgcolor: "#000000",
        font: { color: "#ffffff" },
        hovermode: "x unified",
        legend: { orientation: "h", y: -0.25, font: { size: isMobile ? 9 : 11 } },
        xaxis: {
            title: "Time",
            color: "#cbd5e1",
            gridcolor: "#334155",
            linecolor: "#475569",
            xhoverformat: "%b %d, %I:%M %p",
            range: [forecastRangeStart(currentTime), forecastRangeEnd(currentTime, 7)],
        },
        yaxis: {
            title: `Temperature (${TEMPERATURE_UNIT})`,
            color: "#cbd5e1",
            gridcolor: "#334155",
            linecolor: "#475569",
        },
        modebar: { orientation: "v" },
        shapes: [{
            type: "line",
            x0: currentTime,
            x1: currentTime,
            xref: "x",
            y0: 0,
            y1: 1,
            yref: "paper",
            line: { color: "#ad00a3", width: 2, dash: "dash" },
        }],
        annotations: [{
            x: currentTime,
            xref: "x",
            y: 1,
            yref: "paper",
            text: "Now",
            showarrow: false,
            yshift: 20,
            font: { color: "#ad00a3", size: 12 },
        }],
    };

    return Plotly.newPlot("temp-chart", traces, layout, { responsive: true });
}

function formatLocalDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function getVerificationDates() {
    // Leave a seven-day buffer for the reanalysis archive to become available.
    const end = new Date();
    end.setDate(end.getDate() - 7);
    end.setHours(0, 0, 0, 0);
    const start = new Date(end);
    start.setDate(start.getDate() - 29);
    return { start: formatLocalDate(start), end: formatLocalDate(end) };
}

async function getHistoricalReference(dates, location) {
    const url = buildApiUrl("https://archive-api.open-meteo.com/v1/archive", {
        ...getBaseQuery(location),
        start_date: dates.start,
        end_date: dates.end,
        hourly: "temperature_2m",
    });
    const data = await fetchJson(url);
    return data.hourly;
}

async function getPreviousRuns(model, dates, location) {
    const hourly = [1, 2, 3]
        .map((day) => `temperature_2m_previous_day${day}`)
        .join(",");
    const url = buildApiUrl("https://previous-runs-api.open-meteo.com/v1/forecast", {
        ...getBaseQuery(location),
        models: model.id,
        start_date: dates.start,
        end_date: dates.end,
        hourly,
    });
    const data = await fetchJson(url);
    return data.hourly;
}

function calculateMae(forecastTimes, forecastValues, observedByTime) {
    const errors = [];
    forecastTimes.forEach((time, index) => {
        const forecast = forecastValues[index];
        const observed = observedByTime.get(time);
        if (Number.isFinite(forecast) && Number.isFinite(observed)) {
            errors.push(Math.abs(forecast - observed));
        }
    });
    if (errors.length === 0) return { mae: null, count: 0 };
    return {
        mae: errors.reduce((sum, error) => sum + error, 0) / errors.length,
        count: errors.length,
    };
}

function renderMaeTable(container, rows, dates, location) {
    const modelRows = rows.map(({ model, scores }) => `
        <tr>
            <th scope="row">${model.name}</th>
            ${[1, 2, 3].map((day) => {
                const score = scores[day];
                return `<td>${score?.mae == null ? "—" : `${score.mae.toFixed(1)} ${TEMPERATURE_UNIT}`}</td>`;
            }).join("")}
        </tr>
    `).join("");

    container.innerHTML = `
        <h2>Historical Temperature Forecast MAE</h2>
        <p><strong>Location:</strong> ${location.name}</p>
        <p>Lower MAE means forecasts were closer to the reference. Verification period: ${dates.start} through ${dates.end}.</p>
        <table class="weather-table">
            <thead>
                <tr><th scope="col">Model</th><th scope="col">24-hour lead</th><th scope="col">48-hour lead</th><th scope="col">72-hour lead</th></tr>
            </thead>
            <tbody>${modelRows}</tbody>
        </table>
        <p>Reference: Open-Meteo ERA5 reanalysis at this location, not direct station observations. Scores use matching hourly timestamps only.</p>
    `;
}

async function renderHistoricalMae(container, location, isCurrentRequest) {
    const dates = getVerificationDates();
    container.textContent = "Loading historical forecast accuracy…";

    try {
        const [reference, ...runResults] = await Promise.all([
            getHistoricalReference(dates, location),
            ...FORECAST_MODELS.map(async (model) => ({
                model,
                hourly: await getPreviousRuns(model, dates, location),
            })),
        ]);
        if (!isCurrentRequest()) return;
        const observedByTime = new Map(
            reference.time.map((time, index) => [time, reference.temperature_2m[index]])
        );

        const scores = runResults.map(({ model, hourly }) => {
            const byLead = {};
            [1, 2, 3].forEach((day) => {
                const key = `temperature_2m_previous_day${day}`;
                byLead[day] = calculateMae(
                    hourly.time,
                    hourly[key] ?? [],
                    observedByTime
                );
            });
            return { model, scores: byLead };
        });

        renderMaeTable(container, scores, dates, location);
    } catch (error) {
        console.error("Unable to calculate historical forecast MAE:", error);
        if (isCurrentRequest()) {
            container.textContent = "Historical MAE could not be loaded. Check the browser console for details.";
        }
    }
}

function createLocationSelector(onChange) {
    const wrapper = document.createElement("div");
    wrapper.className = "location-selector";
    wrapper.innerHTML = `
        <label for="weather-location">Choose a location:</label>
        <select id="weather-location" aria-label="Choose weather location">
            ${LOCATIONS.map((location) => `<option value="${location.id}">${location.name}</option>`).join("")}
        </select>
    `;
    wrapper.querySelector("select").addEventListener("change", (event) => {
        const location = LOCATIONS.find((item) => item.id === event.target.value);
        if (location) onChange(location);
    });
    return wrapper;
}

async function initializeWeatherApp() {
    const weatherContainer = document.getElementById("weather");
    const chart = document.getElementById("temp-chart");
    const locationSelector = createLocationSelector(loadLocation);
    weatherContainer.insertAdjacentElement("beforebegin", locationSelector);

    const dailyContainer = document.createElement("section");
    dailyContainer.id = "daily-forecast";
    weatherContainer.insertAdjacentElement("afterend", dailyContainer);

    const maeContainer = document.createElement("section");
    maeContainer.id = "forecast-mae";
    chart.insertAdjacentElement("afterend", maeContainer);

    let requestNumber = 0;
    async function loadLocation(location) {
        const thisRequest = ++requestNumber;
        const isCurrentRequest = () => thisRequest === requestNumber;
        weatherContainer.innerHTML = "<p>Loading weather...</p>";
        dailyContainer.innerHTML = "<p>Loading daily forecast...</p>";
        maeContainer.innerHTML = "<p>Loading historical forecast accuracy...</p>";
        const oldRangeControl = chart.previousElementSibling;
        if (oldRangeControl?.classList.contains("forecast-range-control")) oldRangeControl.remove();
        if (window.Plotly) Plotly.purge(chart);
        chart.textContent = "";

        const [data, modelResults] = await Promise.all([
            getWeatherData(location),
            Promise.allSettled(FORECAST_MODELS.map((model) => getModelForecast(model, location))),
        ]);
        if (!isCurrentRequest()) return;
        if (!data?.current) {
            weatherContainer.textContent = "Couldn't load current weather data. Please try again later.";
            dailyContainer.textContent = "";
            chart.textContent = "";
            maeContainer.textContent = "";
            return;
        }

        renderWeatherSummary(weatherContainer, data.current, location);
        const modelForecasts = modelResults
            .filter((result) => result.status === "fulfilled")
            .map((result) => result.value);
        modelResults
            .filter((result) => result.status === "rejected")
            .forEach((result) => console.error(`A forecast model failed for ${location.name}:`, result.reason));

        if (modelForecasts.length === 0) {
            dailyContainer.textContent = "Daily forecast details are unavailable.";
            chart.textContent = "No model forecasts could be loaded.";
        } else {
            renderDailyForecast(dailyContainer, modelForecasts, data.current.time, data.hourly);
            const rangeControl = createForecastRangeControl(data.current.time);
            chart.insertAdjacentElement("beforebegin", rangeControl);
            await renderTemperatureChart(modelForecasts, data.current.time);
        }

        await renderHistoricalMae(maeContainer, location, isCurrentRequest);
    }

    await loadLocation(LOCATIONS[0]);
}

initializeWeatherApp().catch((error) => {
    console.error("Weather app failed to start:", error);
    const weatherContainer = document.getElementById("weather");
    weatherContainer.textContent = "The weather display could not start. Check the browser console for details.";
});
