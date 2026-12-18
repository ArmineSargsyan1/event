import Order from "../models/Order.js";
import Delivery from "../models/Delivery.js";
import CourierProfile from "../models/CourierProfile.js";
import Socket from "./Socket.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getOsrmProfile = (transportType) => {
  switch (transportType) {
    case "foot":
      return "foot";
    case "bicycle":
      return "bike";
    default:
      return "driving";
  }
};



async function getRouteFromOSRM(start, end, transportType = "driving") {
  const profile = getOsrmProfile(transportType);

  const baseUrl = "https://router.project-osrm.org/route/v1/";

  const url =
    baseUrl +
    profile +
    "/" +
    start.lng +
    "," +
    start.lat +
    ";" +
    end.lng +
    "," +
    end.lat +
    "?overview=full&geometries=geojson";

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`OSRM HTTP ${response.status}`);
      }

      const data = await response.json();

      if (data.code !== "Ok" || !data.routes?.length) {
        throw new Error("Route not found");
      }

      const route = data.routes[0];

      return {
        points: route.geometry.coordinates.map(([lng, lat]) => ({
          lat,
          lng,
        })),
        distanceMeters: route.distance,
        durationSeconds: route.duration,
      };
    } catch (error) {
      console.error(`[OSRM Attempt ${attempt}]`, error.message);

      if (attempt < 3) {
        await sleep(1000);
      }
    }
  }

  const distanceMeters = getDistanceMeters(start, end);

  const speedMetersPerSec =
    transportType === "foot"
      ? 1.4
      : transportType === "bicycle"
        ? 4.2
        : 8.3;

  const durationSeconds = Math.max(
    10,
    distanceMeters / speedMetersPerSec
  );

  const steps = Math.max(10, Math.round(durationSeconds));
  const fallbackPoints = [];

  for (let i = 0; i <= steps; i++) {
    const progress = i / steps;

    fallbackPoints.push({
      lat: start.lat + (end.lat - start.lat) * progress,
      lng: start.lng + (end.lng - start.lng) * progress,
    });
  }

  return {
    points: fallbackPoints,
    distanceMeters,
    durationSeconds,
  };
}


// async function getRouteFromOSRM(start, end, transportType = "driving") {
//   const profile = getOsrmProfile(transportType);
//   const url =
//     `https://project-osrm.org{profile}/` +
//     `${start.lng},${start.lat};${end.lng},${end.lat}` +
//     `?overview=full&geometries=geojson`;
//
//   try {
//     const response = await fetch(url);
//
//     if (!response.ok) {
//       throw new Error(`OSRM HTTP ${response.status}`);
//     }
//
//     const data = await response.json();
//
//     if (data.code !== "Ok" || !data.routes || !data.routes.length) {
//       throw new Error("Route not found");
//     }
//
//     const route = data.routes.at(0);
//
//     return {
//       points: route.geometry.coordinates.map(([lng, lat]) => ({
//         lat,
//         lng,
//       })),
//       distanceMeters: route.distance,
//       durationSeconds: route.duration,
//     };
//   } catch (error) {
//     console.error("[OSRM]", error.message);
//
//     const distanceMeters = getDistanceMeters(start, end);
//     const speedMetersPerSec =
//       transportType === "foot" ? 1.4 : transportType === "bicycle" ? 4.2 : 8.3;
//     const durationSeconds = Math.max(10, distanceMeters / speedMetersPerSec);
//     const steps = Math.max(10, Math.round(durationSeconds));
//     const fallbackPoints = [];
//
//     for (let i = 0; i <= steps; i++) {
//       const progress = i / steps;
//       fallbackPoints.push({
//         lat: start.lat + (end.lat - start.lat) * progress,
//         lng: start.lng + (end.lng - start.lng) * progress,
//       });
//     }
//
//     return {
//       points: fallbackPoints,
//       distanceMeters,
//       durationSeconds,
//     };
//   }
// }

function getDistanceMeters(start, end) {
  const R = 6371000;
  const toRad = (value) => (value * Math.PI) / 180;

  const dLat = toRad(end.lat - start.lat);
  const dLng = toRad(end.lng - start.lng);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(start.lat)) *
    Math.cos(toRad(end.lat)) *
    Math.sin(dLng / 2) ** 2;

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function assignCourierAtomically(orderId) {
  return CourierProfile.sequelize.transaction(async (transaction) => {
    const delivery = await Delivery.findOne({
      where: { orderId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!delivery) {
      throw new Error("Delivery not found");
    }

    if (
      delivery.courierId ||
      [
        "accepted",
        "arrived_at_pickup",
        "picked_up",
        "delivered",
        "cancelled",
      ].includes(delivery.status)
    ) {
      return {
        alreadyAssigned: true,
      };
    }

    const pickupPos = {
      lat: Number(delivery.pickupLatitude),
      lng: Number(delivery.pickupLongitude),
    };

    const validPosition = (pos) =>
      Number.isFinite(pos.lat) &&
      Number.isFinite(pos.lng) &&
      pos.lat !== 0 &&
      pos.lng !== 0 &&
      Math.abs(pos.lat) <= 90 &&
      Math.abs(pos.lng) <= 180;

    if (!validPosition(pickupPos)) {
      throw new Error("Invalid pickup coordinates");
    }

    const courier = await CourierProfile.findOne({
      where: {
        status: "online",
      },
      order: [["id", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!courier) {
      await delivery.update(
        {
          status: "searching",
          courierId: null,
        },
        { transaction }
      );

      return {
        noCourier: true,
      };
    }

    const currentLat = Number(courier.currentLatitude);
    const currentLng = Number(courier.currentLongitude);

    const courierStartPos = {
      lat:
        Number.isFinite(currentLat) && currentLat !== 0
          ? currentLat
          : pickupPos.lat + 0.008,
      lng:
        Number.isFinite(currentLng) && currentLng !== 0
          ? currentLng
          : pickupPos.lng + 0.008,
    };

    await courier.update(
      {
        status: "busy",
      },
      { transaction }
    );

    await delivery.update(
      {
        courierId: courier.userId,
        status: "accepted",
      },
      { transaction }
    );

    return {
      delivery,
      courierProfile: courier,
      courierStartPos,
      pickupPos,
    };
  });
}


async function moveAlongRoute(
  routeData,
  currentStatus,
  orderId,
  courierProfile
) {
  const { points, distanceMeters, durationSeconds } = routeData;

  if (!points || points.length === 0) {
    throw new Error("Route has no points");
  }

  const segmentDistances = [];
  let totalRouteDistance = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const dist = getDistanceMeters(points.at(i), points.at(i + 1));
    segmentDistances.push(dist);
    totalRouteDistance += dist;
  }

  const getPositionAtProgress = (progress) => {
    if (progress <= 0 || points.length === 1) {
      return { point: points.at(0), index: 0 };
    }
    if (progress >= 1 || totalRouteDistance === 0) {
      return { point: points.at(-1), index: points.length - 1 };
    }

    const targetDist = totalRouteDistance * progress;
    let accumulated = 0;

    for (let i = 0; i < segmentDistances.length; i++) {
      const segDist = segmentDistances.at(i);
      if (accumulated + segDist >= targetDist) {
        const segProgress = segDist === 0 ? 0 : (targetDist - accumulated) / segDist;
        const p1 = points.at(i);
        const p2 = points.at(i + 1);
        return {
          point: {
            lat: p1.lat + (p2.lat - p1.lat) * segProgress,
            lng: p1.lng + (p2.lng - p1.lng) * segProgress,
          },
          index: i,
        };
      }
      accumulated += segDist;
    }

    return { point: points.at(-1), index: points.length - 1 };
  };

  const totalSeconds = Math.max(1, Math.round(durationSeconds));

  for (let elapsed = 0; elapsed <= totalSeconds; elapsed++) {
    const progress = elapsed / totalSeconds;
    const { point: currentPoint, index: pointIndex } = getPositionAtProgress(progress);

    const remainingMeters = distanceMeters * (1 - progress);
    const remainingSeconds = durationSeconds * (1 - progress);

    const remainingKm = Number((remainingMeters / 1000).toFixed(1));
    const remainingMinutes =
      remainingSeconds <= 0 ? 0 : Math.ceil(remainingSeconds / 60);

    await courierProfile.update({
      currentLatitude: currentPoint.lat,
      currentLongitude: currentPoint.lng,
    });

    await Socket.emit(
      `order_${orderId}`,
      {
        orderId: Number(orderId),
        status: currentStatus,
        lat: currentPoint.lat,
        lng: currentPoint.lng,
        remainingKm,
        remainingMinutes,
        routePoints: [currentPoint, ...points.slice(pointIndex + 1)],
      },
      "courier:location"
    );

    if (elapsed < totalSeconds) {
      await sleep(1000);
    }
  }
}


export const startCourierSimulation = async (orderId) => {
  let courierProfile = null;

  try {
    const order = await Order.findByPk(orderId);

    if (!order) {
      console.error(`[Simulation] Order not found: ${orderId}`);
      return;
    }

    const assignment = await assignCourierAtomically(orderId);

    if (assignment.alreadyAssigned) {
      console.log(
        `[Simulation] Order ${orderId} is already assigned or started`
      );
      return;
    }

    if (assignment.noCourier) {
      await Socket.emit(
        `order_${orderId}`,
        {
          orderId: Number(orderId),
          status: "searching",
          message: "Waiting for an available courier",
        },
        "order:status"
      );

      console.log(`[Simulation] No available courier for order ${orderId}`);
      return;
    }

    const { delivery, pickupPos, courierStartPos } = assignment;
    courierProfile = assignment.courierProfile;

    const routeToRestaurant = await getRouteFromOSRM(
      courierStartPos,
      pickupPos,
      courierProfile.transportType
    );

    await Socket.emit(
      `order_${orderId}`,
      {
        orderId: Number(orderId),
        status: "accepted",
        lat: courierStartPos.lat,
        lng: courierStartPos.lng,
        transportType: courierProfile.transportType,
        routePoints: routeToRestaurant.points,
        message: "Courier assigned and heading to the restaurant",
      },
      "order:status"
    );

    await moveAlongRoute(
      routeToRestaurant,
      "accepted",
      orderId,
      courierProfile
    );

    await delivery.update({
      status: "arrived_at_pickup",
    });

    await Socket.emit(
      `order_${orderId}`,
      {
        orderId: Number(orderId),
        status: "arrived_at_pickup",
        lat: pickupPos.lat,
        lng: pickupPos.lng,
        remainingKm: 0,
        remainingMinutes: 0,
        routePoints: [],
        message: "Courier arrived at the restaurant",
      },
      "order:status"
    );

    await sleep(4000);

    await delivery.update({
      status: "picked_up",
    });

    const dropOffPos = {
      lat: Number(delivery.dropOffLatitude),
      lng: Number(delivery.dropOffLongitude),
    };

    const validDropOff =
      Number.isFinite(dropOffPos.lat) &&
      Number.isFinite(dropOffPos.lng) &&
      dropOffPos.lat !== 0 &&
      dropOffPos.lng !== 0 &&
      Math.abs(dropOffPos.lat) <= 90 &&
      Math.abs(dropOffPos.lng) <= 180;

    if (!validDropOff) {
      throw new Error("Invalid drop-off coordinates");
    }

    const routeToCustomer = await getRouteFromOSRM(
      pickupPos,
      dropOffPos,
      courierProfile.transportType
    );

    await Socket.emit(
      `order_${orderId}`,
      {
        orderId: Number(orderId),
        status: "picked_up",
        lat: pickupPos.lat,
        lng: pickupPos.lng,
        routePoints: routeToCustomer.points,
        message: "Order picked up and on the way to you",
      },
      "order:status"
    );

    await moveAlongRoute(
      routeToCustomer,
      "picked_up",
      orderId,
      courierProfile
    );

    await delivery.update({
      status: "delivered",
    });

    await courierProfile.update({
      status: "online",
      currentLatitude: dropOffPos.lat,
      currentLongitude: dropOffPos.lng,
    });

    await Socket.emit(
      `order_${orderId}`,
      {
        orderId: Number(orderId),
        status: "delivered",
        lat: dropOffPos.lat,
        lng: dropOffPos.lng,
        remainingKm: 0,
        remainingMinutes: 0,
        routePoints: [],
        message: "Order delivered",
      },
      "order:status"
    );

    console.log(`[Simulation] Order ${orderId} delivered successfully`);
  } catch (error) {
    console.error(`[Simulation] Error for order ${orderId}:`, error);

    if (courierProfile) {
      await courierProfile.update({ status: "online" }).catch(() => {});
    }
  }
};
