export async function getData() {
    const url = "https://api.open-meteo.com/v1/forecast?latitude=39.713362&longitude=-86.281870&hourly=temperature_2m,&current=temperature_2m,wind_speed_10m,relative_humidity_2m,apparent_temperature,&timezone=auto&temperature_unit=fahrenheit&wind_speed_unit=mph"

    try {
        const response = await fetch(url);
        if(!response.ok) {
            throw new Error(`Response status: ${response.status}`);
        }

        return await response.json();
    }   catch (error) {
        console.error(error.message);
        return null;
    }
}

async function showWeather() {
    const data = await getData();
    if (!data) return;

    console.log("Current Temp", data.current.temperature_2m);
    console.log("Current Relative Humidity", data.relative_humidity_2m);
}

showWeather();
