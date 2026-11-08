// import slugify from "slugify";
// import Attraction from "../models/Attraction.js";
//
// const GEOAPIFY_API_KEY = "99e2ef51b05b45b382d05d2bf86f3868";
//
// const mapCategory = (categories = []) => {
//   if (categories.includes("tourism.attraction.monastery") || categories.includes("religion.place_of_worship")) return "monastery";
//   if (categories.includes("tourism.attraction.museum")) return "museum";
//   if (categories.includes("tourism.attraction.fortress")) return "fortress";
//   if (categories.includes("natural.mountain")) return "mountain";
//   if (categories.includes("natural.water")) return "lake";
//
//   return "historical";
// };
//
// export const seedAttractions = async () => {
//   try {
//
//     const lat = 40.1792;
//     const lon = 44.5152;
//     // const url = `https://geoapify.com{lon},${lat},150000&limit=30&apiKey=${GEOAPIFY_API_KEY}`;
//     const url = `https://api.geoapify.com/v2/places?categories=tourism.attraction&filter=circle:${lon},${lat},150000&limit=30&apiKey=${GEOAPIFY_API_KEY}`;
//     const res = await fetch(url);
//     const data = await res.json();
//
//     if (!data.features || data.features.length === 0) {
//       return;
//     }
//
//     const attractionsToInsert = [];
//     const usedSlugs = new Set();
//
//     for (const item of data.features) {
//       const props = item.properties;
//       const coords = item.geometry.coordinates;
//
//       if (!props.name) continue;
//
//       let baseSlug = slugify(props.name, { lower: true, strict: true });
//
//       let slug = baseSlug;
//       let counter = 1;
//       while (usedSlugs.has(slug)) {
//         slug = `${baseSlug}-${counter}`;
//         counter++;
//       }
//       usedSlugs.add(slug);
//
//       attractionsToInsert.push({
//         name: props.name,
//         slug: slug,
//         category: mapCategory(props.categories),
//         region: props.state || props.county || props.city || "Armenia",
//         description: props.formatted || `${props.name} is a beautiful historic place located in Armenia.`,
//         latitude: coords[1],
//         longitude: coords[0],
//         image: null,
//         rating: (Math.random() * (5.0 - 4.2) + 4.2).toFixed(1),
//         featured: Math.random() > 0.7
//       });
//     }
//
//
//     await Attraction.bulkCreate(attractionsToInsert, { ignoreDuplicates: true });
//
//
//   } catch (error) {
//     console.error( error);
//   }
// };








// import "dotenv/config";
// import sequelize from "../clients/db.sequelize.mysql.js";
// import Landmark from "../models/Landmarks.js";
//
// const API_KEY = process.env.GEOAPIFY_API_KEY;
//
// const regions = [
//   { city: "Yerevan", rect: [44.40, 40.05, 44.65, 40.30] },
//   { city: "Aragatsotn", rect: [43.70, 40.20, 44.50, 40.80] },
//   { city: "Ararat", rect: [44.30, 39.70, 45.10, 40.10] },
//   { city: "Armavir", rect: [43.60, 40.00, 44.50, 40.30] },
//   { city: "Kotayk", rect: [44.40, 40.20, 45.10, 40.70] },
//   { city: "Gegharkunik", rect: [44.70, 40.10, 45.90, 40.70] },
//   { city: "Lori", rect: [44.00, 40.70, 45.00, 41.30] },
//   { city: "Tavush", rect: [44.70, 40.80, 46.60, 41.30] },
//   { city: "Shirak", rect: [43.45, 40.50, 44.30, 41.15] },
//   { city: "Syunik", rect: [45.50, 38.85, 46.60, 39.70] },
//   { city: "Vayots Dzor", rect: [44.80, 39.50, 45.80, 40.10] },
// ];
//
// const ARMENIA = {
//   west: 43.447,
//   south: 38.840,
//   east: 46.634,
//   north: 41.301,
// };
//
// function getLandmarkType(categories = [], name = "") {
//   const value = `${categories.join(" ")} ${name}`.toLowerCase();
//
//   if (value.includes("museum")) return "museum";
//   if (/monastery|monastic/.test(value)) return "monastery";
//   if (/church|cathedral|chapel|basilica/.test(value)) return "church";
//   if (/waterfall|cascade/.test(value)) return "waterfall";
//   if (/\blake\b|reservoir/.test(value)) return "lake";
//   if (/mountain|peak|summit/.test(value)) return "mountain";
//   if (/cave|cavern|grotto/.test(value)) return "cave";
//   if (/fortress|castle|citadel/.test(value)) return "fortress";
//   if (/viewpoint|panorama|observation point/.test(value)) return "viewpoint";
//   if (/park|forest|nature reserve|garden/.test(value)) return "nature";
//
//   return "historical";
// }
//
// async function fetchLandmarks(rect) {
//   const [lon1, lat1, lon2, lat2] = rect;
//
//   const params = new URLSearchParams({
//     categories: [
//       "tourism.attraction",
//       "tourism.sights",
//       "entertainment.museum",
//     ].join(","),
//     filter: `rect:${lon1},${lat1},${lon2},${lat2}`,
//     limit: "500",
//     apiKey: API_KEY,
//   });
//
//   const response = await fetch(
//     `https://api.geoapify.com/v2/places?${params}`
//   );
//
//   if (!response.ok) {
//     throw new Error(
//       `Geoapify ${response.status}: ${await response.text()}`
//     );
//   }
//
//   const data = await response.json();
//   return data.features ?? [];
// }
//
// export async function seedLandmarks() {
//   if (!API_KEY) {
//     throw new Error("GEOAPIFY_API_KEY is missing from .env");
//   }
//
//   await sequelize.authenticate();
//
//   let inserted = 0;
//   let skipped = 0;
//   let failed = 0;
//
//   try {
//     for (const region of regions) {
//       console.log(`Fetching landmarks: ${region.city}`);
//
//       let features;
//
//       try {
//         features = await fetchLandmarks(region.rect);
//       } catch (error) {
//         failed++;
//         console.error(`Fetch failed for ${region.city}:`, error.message);
//         continue;
//       }
//
//       console.log(`${region.city}: ${features.length} results received`);
//
//       for (const feature of features) {
//         const properties = feature.properties ?? {};
//         const coordinates = feature.geometry?.coordinates;
//
//         if (!properties.name || !coordinates) continue;
//
//         const [longitude, latitude] = coordinates;
//
//         if (
//           longitude < ARMENIA.west ||
//           longitude > ARMENIA.east ||
//           latitude < ARMENIA.south ||
//           latitude > ARMENIA.north
//         ) {
//           continue;
//         }
//
//         const landmark = {
//           name: properties.name.trim(),
//           type: getLandmarkType(
//             properties.categories ?? [],
//             properties.name
//           ),
//           city: region.city,
//           latitude: Number(latitude.toFixed(7)),
//           longitude: Number(longitude.toFixed(7)),
//         };
//
//         try {
//           const existing = await Landmark.findOne({
//             where: {
//               name: landmark.name,
//               latitude: landmark.latitude,
//               longitude: landmark.longitude,
//             },
//           });
//
//           if (existing) {
//             skipped++;
//             continue;
//           }
//
//           await Landmark.create(landmark);
//           inserted++;
//           console.log(`Added: ${landmark.name}`);
//         } catch (error) {
//           failed++;
//           console.error(
//             `Could not insert ${landmark.name}:`,
//             error.message
//           );
//         }
//       }
//     }
//
//     console.log("\nLandmarks seeding completed.");
//     console.log({ inserted, skipped, failed });
//   } finally {
//     // Չենք փակում sequelize կապը, քանի որ այն կարող է օգտագործվել սերվերի կողմից։
//   }
// }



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




//
// import "dotenv/config";
// import sequelize from "../clients/db.sequelize.mysql.js";
// import { Attraction } from "../models/index.js";
//
// const API_KEY = process.env.GEOAPIFY_API_KEY;
//
// // Հայաստանի մոտավոր աշխարհագրական սահմանները
// const ARMENIA = {
//   west: 43.447,
//   south: 38.840,
//   east: 46.634,
//   north: 41.301,
// };
//
// // Մի քանի փոքր տարածքներով որոնում՝ ծածկույթը բարելավելու համար
// const regions = [
//   { name: "Yerevan", rect: [44.40, 40.05, 44.65, 40.30] },
//   { name: "Aragatsotn", rect: [43.70, 40.20, 44.50, 40.80] },
//   { name: "Ararat", rect: [44.30, 39.70, 45.10, 40.10] },
//   { name: "Armavir", rect: [43.60, 40.00, 44.50, 40.30] },
//   { name: "Kotayk", rect: [44.40, 40.20, 45.10, 40.70] },
//   { name: "Gegharkunik", rect: [44.70, 40.10, 45.90, 40.70] },
//   { name: "Lori", rect: [44.00, 40.70, 45.00, 41.30] },
//   { name: "Tavush", rect: [44.70, 40.80, 46.60, 41.30] },
//   { name: "Shirak", rect: [43.45, 40.50, 44.30, 41.15] },
//   { name: "Syunik", rect: [45.50, 38.85, 46.60, 39.70] },
//   { name: "Vayots Dzor", rect: [44.80, 39.50, 45.80, 40.10] },
// ];
//
// const categories = [
//   "tourism",
//   "entertainment.museum",
//   "natural",
// ];
//
// function makeSlug(name) {
//   return name
//     .toLowerCase()
//     .normalize("NFD")
//     .replace(/[\u0300-\u036f]/g, "")
//     .replace(/[^a-z0-9]+/g, "-")
//     .replace(/^-|-\$/g, "");
// }
//
// async function fetchAttractions(rect) {
//   const [lon1, lat1, lon2, lat2] = rect;
//
//   const params = new URLSearchParams({
//     categories: categories.join(","),
//     filter: `rect:${lon1},${lat1},${lon2},${lat2}`,
//     limit: "500",
//     apiKey: API_KEY,
//   });
//
//   const url = `https://api.geoapify.com/v2/places?${params}`;
//   const response = await fetch(url);
//
//   if (!response.ok) {
//     const errorText = await response.text();
//     throw new Error(`Geoapify error ${response.status}: ${errorText}`);
//   }
//
//   const data = await response.json();
//   return data.features ?? [];
// }
//
// // Ֆունկցիան արտահանվում է Express-ի կամ Migration-ի մեջ կանչելու համար
// export async function seedAttractions() {
//   if (!API_KEY) {
//     throw new Error("GEOAPIFY_API_KEY is missing from .env");
//   }
//
//   // Օգտագործում ենք արդեն իսկ բացված կապը, որպեսզի չփակենք հիմնական սերվերը
//   await sequelize.authenticate();
//   console.log("Database verification for attractions complete.");
//
//   const allPlaces = new Map();
//
//   for (const region of regions) {
//     console.log(`Fetching attractions: ${region.name}`);
//
//     try {
//       const features = await fetchAttractions(region.rect);
//
//       for (const feature of features) {
//         const properties = feature.properties ?? {};
//         const coordinates = feature.geometry?.coordinates;
//
//         if (!properties.name || !coordinates) {
//           continue;
//         }
//
//         const [longitude, latitude] = coordinates;
//
//         if (
//           longitude < ARMENIA.west ||
//           longitude > ARMENIA.east ||
//           latitude < ARMENIA.south ||
//           latitude > ARMENIA.north
//         ) {
//           continue;
//         }
//
//         const slug = makeSlug(properties.name);
//         if (!slug) continue;
//
//         const key = `${slug}-${latitude.toFixed(5)}-${longitude.toFixed(5)}`;
//
//         if (!allPlaces.has(key)) {
//           allPlaces.set(key, {
//             name: properties.name,
//             slug,
//             category: properties.categories?.includes("tourism.museum")
//               ? "museum"
//               : properties.categories?.includes("heritage")
//                 ? "heritage"
//                 : "attraction",
//             region: region.name,
//             description: properties.address_line2 || properties.address_line1 || `${properties.name}, Armenia`,
//             latitude,
//             longitude,
//             image: null,
//             rating: 0,
//             featured: false,
//           });
//         }
//       }
//
//       console.log(`${region.name}: ${features.length} results received`);
//     } catch (error) {
//       console.error(`Failed to fetch ${region.name}:`, error.message);
//     }
//   }
//
//   let inserted = 0;
//   let skipped = 0;
//
//   for (const place of allPlaces.values()) {
//     try {
//       const existing = await Attraction.findOne({
//         where: {
//           name: place.name,
//           latitude: place.latitude,
//           longitude: place.longitude,
//         },
//       });
//
//       if (existing) {
//         skipped++;
//         continue;
//       }
//
//       await Attraction.create(place);
//       inserted++;
//       console.log(`Added: ${place.name}`);
//     } catch (error) {
//       console.error(`Could not insert ${place.name}:`, error.message);
//     }
//   }
//
//   console.log("\nAttractions seeding completed.");
//   console.log(`Unique places found: ${allPlaces.size}`);
//   console.log(`Inserted: ${inserted}`);
//   console.log(`Skipped: ${skipped}`);
//
//   // ՈՒՂՂՈՒՄ. Հեռացվել է sequelize.close()-ը, որպեսզի Express սերվերի կապը բազայի հետ չփակվի:
// }
//
// // ՈՒՂՂՈՒՄ. Ավտոմատ կանչվող seedAttractions().catch() հատվածը ամբողջությամբ հեռացվել է:
