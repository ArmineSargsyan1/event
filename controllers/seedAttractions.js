import "dotenv/config";
import sequelize from "../clients/db.sequelize.mysql.js";
import Landmark from "../models/Landmarks.js";

const API_KEY = process.env.GEOAPIFY_API_KEY;

const ARMENIA = {
  west: 43.447,
  south: 38.840,
  east: 46.634,
  north: 41.301,
};

const CATEGORIES = [
  "tourism.attraction",
  "tourism.sights",
  "entertainment.museum",
];

function getType(categories = [], name = "") {
  const value = `${categories.join(" ")} ${name}`.toLowerCase();

  if (value.includes("museum")) return "museum";
  if (/monastery|monastic/.test(value)) return "monastery";
  if (/church|cathedral|chapel|basilica/.test(value)) return "church";
  if (/waterfall|cascade/.test(value)) return "waterfall";
  if (/\blake\b|reservoir/.test(value)) return "lake";
  if (/mountain|peak|summit/.test(value)) return "mountain";
  if (/cave|cavern|grotto/.test(value)) return "cave";
  if (/fortress|castle|citadel/.test(value)) return "fortress";
  if (/viewpoint|panorama/.test(value)) return "viewpoint";
  if (/park|forest|nature reserve|garden/.test(value)) return "nature";

  return "historical";
}

async function fetchLandmarks(rect) {
  const params = new URLSearchParams({
    categories: CATEGORIES.join(","),
    filter: `rect:${rect.join(",")}`,
    limit: "500",
    apiKey: API_KEY,
  });

  const response = await fetch(
    `https://api.geoapify.com/v2/places?${params}`
  );

  if (!response.ok) {
    throw new Error(`Geoapify error: ${response.status}`);
  }

  const data = await response.json();
  return data.features ?? [];
}

export async function seedLandmarks() {
  if (!API_KEY) {
    throw new Error("GEOAPIFY_API_KEY is missing from .env");
  }

  await sequelize.authenticate();

  let inserted = 0;
  let skipped = 0;
  let failed = 0;

  const step = 0.2;
  const seen = new Set();

  for (
    let lat = ARMENIA.south;
    lat < ARMENIA.north;
    lat += step
  ) {
    for (
      let lon = ARMENIA.west;
      lon < ARMENIA.east;
      lon += step
    ) {
      const rect = [
        lon,
        lat,
        Math.min(lon + step, ARMENIA.east),
        Math.min(lat + step, ARMENIA.north),
      ];

      console.log(
        `Fetching area: ${lat.toFixed(2)}, ${lon.toFixed(2)}`
      );

      let features;

      try {
        features = await fetchLandmarks(rect);
      } catch (error) {
        failed++;
        console.error(error.message);
        continue;
      }

      for (const feature of features) {
        const p = feature.properties ?? {};
        const coordinates = feature.geometry?.coordinates;

        if (!p.name || !coordinates) continue;

        const [longitude, latitude] = coordinates;

        if (
          longitude < ARMENIA.west ||
          longitude > ARMENIA.east ||
          latitude < ARMENIA.south ||
          latitude > ARMENIA.north
        ) {
          continue;
        }

        const name = p.name.trim();
        const latValue = Number(latitude.toFixed(7));
        const lonValue = Number(longitude.toFixed(7));
        const key = `${name.toLowerCase()}-${latValue}-${lonValue}`;

        if (seen.has(key)) continue;
        seen.add(key);

        try {
          const existing = await Landmark.findOne({
            where: {
              name,
              latitude: latValue,
              longitude: lonValue,
            },
          });

          if (existing) {
            skipped++;
            continue;
          }

          await Landmark.create({
            name,
            type: getType(p.categories ?? [], name),
            city:
              p.city ||
              p.town ||
              p.village ||
              p.municipality ||
              p.county ||
              "Armenia",
            latitude: latValue,
            longitude: lonValue,
          });

          inserted++;
          console.log(`Added: ${name}`);
        } catch (error) {
          failed++;
          console.error(`Insert failed: ${name}`, error.message);
        }
      }
    }
  }

  console.log("Landmarks seeding completed.");
  console.log({ inserted, skipped, failed });
}



