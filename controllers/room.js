import { Op, fn, col} from "sequelize";
import Room from "../models/Room.js";
import Amenity from "../models/Amenity.js";
import RoomOption from "../models/RoomOption.js";
import RoomExtra from "../models/RoomExtra.js";
import Hotels from "../models/Hotels.js";
import Booking from "../models/Booking.js";
import dayjs from "dayjs";
import HotelPhotos from "../models/HotelPhotos.js";
import moment from "moment";



/* =========================================================
   GET ROOMS (USER + FILTER + GEO + PAGINATION)
========================================================= */
const isRoomAvailable = async (roomId, checkIn, checkOut) => {
  const conflict = await Booking.findOne({
    where: {
      room_id: roomId,
      status: "confirmed",
      [Op.or]: [
        {
          check_in: { [Op.lt]: checkOut },
          check_out: { [Op.gt]: checkIn },
        },
      ],
    },
  });

  return !conflict;
};

const calcRoomOptionPrice = (option, nights) => {
  const base = Number(option.price || 0);
  let price = base;

  const modifier = Number(option.price_modifier || 0);
  price = price + (price * modifier) / 100;

  const now = new Date();
  const start = option.discount_start ? new Date(option.discount_start) : null;
  const end = option.discount_end ? new Date(option.discount_end) : null;

  const isDiscountActive =
    start && end && now >= start && now <= end;

  if (isDiscountActive && option.discount_percent) {
    price = price - (price * option.discount_percent) / 100;
  }

  return {
    ...option,
    price_per_night: Number(price.toFixed(2)),
    total_price: Number((price * nights).toFixed(2)),
    discount_active: isDiscountActive,
  };
};



export const getRooms = async (req, res, next) => {
  console.log(req.query,36)
  try {
    const {
      hotel_id, minPrice, maxPrice, guests, bed_type,
      check_in, check_out, page = 1, limit = 10, sort,
    } = req.query;

    const limitInt = Math.max(parseInt(limit) || 10, 1);
    const pageInt = Math.max(parseInt(page) || 1, 1);
    const offset = (pageInt - 1) * limitInt;

    const nights = check_in && check_out ? moment(check_out).diff(moment(check_in), "day") : 1;

    const whereRoom = {
      status: "active",
      ...(hotel_id && { hotel_id: Number(hotel_id) }),
      ...(guests && { max_guests: { [Op.gte]: Number(guests) } }),
      ...(bed_type && { bed_type }),
    };

    const whereOption = { status: "active" };
    if (minPrice) whereOption.price = { ...whereOption.price, [Op.gte]: Number(minPrice) };
    if (maxPrice) whereOption.price = { ...whereOption.price, [Op.lte]: Number(maxPrice) };

    // ==================================================
    // 1. AVAILABILITY FILTER (SQL LEVEL - NO MORE LOOP QUERIES!)
    // ==================================================
    if (check_in && check_out) {
      const bookedRooms = await Booking.findAll({
        attributes: ["room_id"],
        where: {
          status: { [Op.in]: ["pending", "confirmed"] },
          check_in: { [Op.lt]: check_out },
          check_out: { [Op.gt]: check_in },
        },
        group: ["room_id"],
        raw: true,
      });

      const bookedRoomIds = bookedRooms.map((b) => Number(b.room_id));

      if (bookedRoomIds.length > 0) {
        whereRoom.id = { [Op.notIn]: bookedRoomIds };
      }

    }

    // ==================================================
    // 2. ORDERING (DATABASE LEVEL IF POSSIBLE)
    // ==================================================
    let order = [["id", "ASC"]];
    let optionOrder = undefined;
    if (sort === "price_asc") optionOrder = [["price", "ASC"]];
    if (sort === "price_desc") optionOrder = [["price", "DESC"]];

    // ==================================================
    // 3. MAIN FETCH & TOTAL COUNT (RUNNING PARALLEL)
    // ==================================================
    const [rooms, totalCount] = await Promise.all([
      Room.findAll({
        where: whereRoom,
        include: [
          { model: Hotels, as: "hotel" },
          {
            model: HotelPhotos,
            as: "images",
            attributes: ["id", "path"],
            required: false,
            separate: true,
            limit: 5,
            order: [["sort_order", "ASC"]]
          },
          { model: Amenity, as: "amenities", through: { attributes: [] } },
          {
            model: RoomOption,
            as: "options",
            required: Object.keys(whereOption).length > 1,
            where: Object.keys(whereOption).length ? whereOption : undefined,
            order: optionOrder
          },
          { model: RoomExtra, as: "extras" },
        ],
        distinct: true,
        limit: limitInt,
        offset,
        order,
      }),
      Room.count({
        where: whereRoom,
        include: Object.keys(whereOption).length > 1 ? [{ model: RoomOption, as: "options", where: whereOption }] : []
      })
    ]);

    // ==================================================
    // 4. DATA FORMATTING & PRICE CALCULATION
    // ==================================================
    const formattedRooms = rooms.map((room) => {
      const r = room.toJSON();

      const options = (r.options || []).map((opt) => {
        const priced = calcRoomOptionPrice(opt, nights);
        const freeCancellationUntil = check_in
          ? moment(check_in).subtract(opt.free_cancel_days, "day").format("YYYY-MM-DD")
          : null;

        return {
          ...priced,
          free_cancellation_until: freeCancellationUntil,
        };
      });

      const lowestPrice = options.length > 0 ? Math.min(...options.map((o) => o.total_price)) : 0;

      const groupedAmenities = {};
      (r.amenities || []).forEach((a) => {
        const key = a.category || "Other";
        if (!groupedAmenities[key]) groupedAmenities[key] = [];
        groupedAmenities[key].push({ id: a.id, name: a.name, key: a.key });
      });

      return {
        id: r.id,
        hotel_id: r.hotel_id,
        name: r.name,
        type: r.roomType,
        size: r.size,
        bed_type: r.bed_type,
        max_guests: r.max_guests,
        lowest_price: lowestPrice,
        available: true,
        images: r.images || [],
        amenities: r.amenities || [],
        groupedAmenities,
        extras: (r.extras || []).map((e) => ({ id: e.id, name: e.name, type: e.type, price: e.price })),
        options,
        hotel: r.hotel,
      };
    });

    if (sort === "price_asc") {
      formattedRooms.sort((a, b) => a.lowest_price - b.lowest_price);
    } else if (sort === "price_desc") {
      formattedRooms.sort((a, b) => b.lowest_price - a.lowest_price);
    }

    return res.json({
      success: true,
      page: pageInt,
      limit: limitInt,
      total: totalCount,
      data: formattedRooms,
    });

  } catch (error) {
    console.log("GET ROOMS ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Fetch failed",
    });
  }
};



export const getSimilarRooms = async (req, res, next) => {
  try {
    const { roomId, hotelId, property_class } = req.query;

    if (!roomId) {
      return res.status(400).json({
        status: "error",
        message: "roomId is required"
      });
    }


    const rooms = await Room.findAll({
      where: {
        id: { [Op.ne]: Number(roomId) },
        status: "active",
        deleted_at: null,
        ...(hotelId && { hotel_id: Number(hotelId) })
      },
      limit: 3,
      order: [["id", "DESC"]],

      subQuery: false,

      include: [
        {
          model: Hotels,
          as: "hotel",
          attributes: ["property_class", "rating"],
          required: property_class ? true : false,
          ...(property_class && {
            where: { property_class }
          })
        },
        {
          model: RoomOption,
          as: "options",
          where: { status: "active" },
          required: true,
          attributes: ["price"],
          separate: true
        },
        {
          model: HotelPhotos,
          as: "images",
          attributes: ["path", "room_id", "is_main"],
          where: { is_main: true },
          required: false,
          separate: true
        },
        {
          model: Amenity,
          as: "amenities",
          where: { key: ["1_bath", "2_bath", "3_bath"] },
          attributes: ["key", "name"],
          through: { attributes: [] },
          required: false
        }
      ]
    });

    if (!rooms || rooms.length === 0) {
      return res.status(200).json({ status: "success", data: [] });
    }

    const cleanRooms = rooms.map((room) => {
      const plain = room.toJSON();
      const hotelData = plain.hotel || {};
      const roomOptions = plain.options || [];
      const roomPhotos = plain.images || [];
      const roomAmenities = plain.amenities || [];
      const mainImage = roomPhotos.length > 0 ? roomPhotos[0].path : "default-room.jpg";
      const pricesArray = roomOptions.map(opt => opt.price);
      const lowestPrice = pricesArray.length > 0 ? Math.min(...pricesArray) : 0;
      const foundBathroom = roomAmenities[0];
      const bathsCount = foundBathroom ? foundBathroom.name : "1 Bath";

      return {
        id: plain.id,
        name: plain.name,
        image: mainImage,
        property_class: plain.roomType || "Standard Room",
        price: lowestPrice,
        rating: hotelData.rating ? Number(hotelData.rating.toFixed(1)) : 5.0,
        beds: plain.bed_type || "1 King Bed",
        baths: bathsCount,
        size: plain.size ? `${plain.size} sqft` : "400 sqft"
      };
    });

    return res.status(200).json({
      status: "success",
      data: cleanRooms
    });

  } catch (error) {
    next(error);
  }
};


export const getRoomById = async (req, res) => {
  try {
    const { check_in, check_out } = req.query;

    const nights =
      check_in && check_out
        ? dayjs(check_out).diff(dayjs(check_in), "day")
        : 1;

    const room = await Room.findByPk(req.params.id, {
      include: [
        { model: Hotels, as: "hotel" },
        {
          model: Amenity,
          as: "amenities",
          through: { attributes: [] },
        },
        {
          model: RoomOption,
          as: "options",
          required: false,
        },
        { model: RoomExtra, as: "extras" },
        {  model: HotelPhotos,
          as: "images",
          attributes: ["id", "path", "category", "is_main"],
          required: false,
          order: [["sort_order", "ASC"]] },
      ],
    });

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found",
      });
    }

    const r = room.toJSON();

    const available =
      check_in && check_out
        ? await isRoomAvailable(r.id, check_in, check_out)
        : true;


    const options = (r.options || []).map((opt) => {
      const priced = calcRoomOptionPrice(opt, nights);

      const now = dayjs();
      const hasModifier = Number(opt.priceModifier || opt.price_modifier || 0) < 0;

      const discountStart = opt.discountStart || opt.discount_start;
      const discountEnd = opt.discountEnd || opt.discount_end;

      const isDiscountDateValid =
        discountStart && discountEnd
          ? now.isAfter(dayjs(discountStart)) && now.isBefore(dayjs(discountEnd))
          : true;

      const hasActiveDiscount = hasModifier && isDiscountDateValid;

      const basePricePerNight = Number(opt.price || 0);
      const baseTotalPrice = basePricePerNight * nights;

      const pricedPricePerNight = priced.pricePerNight || priced.price_per_night || basePricePerNight;
      const pricedTotalPrice = priced.totalPrice || priced.total_price || baseTotalPrice;

      const finalPricePerNight = hasActiveDiscount ? pricedPricePerNight : basePricePerNight;
      const finalTotalPrice = hasActiveDiscount ? pricedTotalPrice : baseTotalPrice;

      return {
        id: opt.id,
        roomId: opt.roomId || opt.room_id,
        name: opt.name,
        mealPlan: opt.mealPlan || opt.meal_plan,

        originalPricePerNight: basePricePerNight,
        originalTotalPrice: baseTotalPrice,

        priceModifier: Number(opt.priceModifier || opt.price_modifier || 0),
        discountStart: discountStart,
        discountEnd: discountEnd,

        cancellationType: opt.cancellationType || opt.cancellation_type,
        freeCancelDays: opt.freeCancelDays || opt.free_cancel_days,
        cancelTime: opt.cancelTime || opt.cancel_time || "23:59",

        pricePerNight: finalPricePerNight,
        totalPrice: finalTotalPrice,

        hasActiveDiscount: hasActiveDiscount,
      };
    });


    const lowestPrice =
      options.length > 0
        ? Math.min(...options.map((o) => o.total_price))
        : 0;

    const groupedAmenities = (r.amenities || []).reduce((acc, a) => {
      const key = a.category || "Other";

      if (!acc[key]) acc[key] = [];

      acc[key].push({
        id: a.id,
        name: a.name,
        key: a.key,
      });

      return acc;
    }, {});

    const extras = (r.extras || []).map((e) => ({
      id: e.id,
      name: e.name,
      type: e.type,
      price: Number(e.price || 0),
    }));


    return res.json({
      success: true,
      data: {
        id: r.id,
        hotel_id: r.hotel_id,
        name: r.name,

        room_type: r.roomType || "Standard Room",
        size: r.size,
        bed_type: r.bed_type,
        max_guests: r.max_guests,

        available,

        lowest_price: lowestPrice,

        images: r.images || [],
        amenities: r.amenities || [],
        groupedAmenities,

        extras,
        options,

        hotel: r.hotel,
      },
    });
  } catch (err) {
    console.error("GET ROOM BY ID ERROR:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};


export const getRoomGallery = async (req, res) => {
  try {
    const { roomId } = req.params;
    const { category } = req.query;
    const whereCondition = {
      room_id: roomId
    };

    if (category) {
      whereCondition.category = category;
    }

    const photos = await HotelPhotos.findAll({
      where: whereCondition,
      attributes: {
        exclude: [
          'createdAt',
          'updatedAt',
          'public_id',
          'hotel_id',
          'uploaded_by'
        ]
      },
      order: [["sort_order", "ASC"]],
    });

    return res.status(200).json({
      success: true,
      data: photos
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};











/* =========================================================
   ADMIN DASHBOARD STATS
========================================================= */
export const getRoomDashboardStats = async (req, res) => {
  try {
    const [statusRows, total, deleted] = await Promise.all([
      Room.findAll({
        attributes: [
          "status",
          [fn("COUNT", col("id")), "count"],
        ],
        group: ["status"],
        paranoid: false,
      }),

      Room.count({ paranoid: false }),

      Room.count({
        where: {
          deleted_at: { [Op.not]: null },
        },
        paranoid: false,
      }),
    ]);

    const stats = {
      active: 0,
      draft: 0,
      archived: 0,
      deleted,
      total,
    };

    statusRows.forEach((r) => {
      stats[r.status] = Number(r.dataValues.count);
    });

    const chart = [
      { label: "Active", value: stats.active },
      { label: "Draft", value: stats.draft },
      { label: "Archived", value: stats.archived },
      { label: "Deleted", value: stats.deleted },
    ];

    res.json({
      success: true,
      stats,
      chart,
    });
  } catch (e) {
    res.status(500).json({ message: "Stats failed" });
  }
};


















// geo avelacnel hotelin
// export const getRooms = async (req, res) => {
//   try {
//     const {
//       minPrice,
//       maxPrice,
//       guests,
//       lat,
//       lon,
//       radius = 5,
//       page = 1,
//       limit = 10,
//       sort,
//     } = req.query;
//
//     const offset = (page - 1) * limit;
//
//     const distanceLiteral =
//       lat && lon
//         ? `(6371 * acos(
//           cos(radians(${lat})) *
//           cos(radians(Hotels.lat)) *
//           cos(radians(Hotels.lon) - radians(${lon})) +
//           sin(radians(${lat})) *
//           sin(radians(Hotels.lat))
//         ))`
//         : null;
//
//     let order = [];
//
//     if (sort === "price_asc") {
//       order = [[fn("MIN", col("RoomOptions.price")), "ASC"]];
//     }
//
//     if (sort === "price_desc") {
//       order = [[fn("MIN", col("RoomOptions.price")), "DESC"]];
//     }
//
//     const rooms = await Room.findAll({
//       attributes: {
//         include: [
//           [fn("MIN", col("RoomOptions.price")), "min_price"],
//           ...(distanceLiteral
//             ? [[sequelize.literal(distanceLiteral), "distance"]]
//             : []),
//         ],
//       },
//
//       where: {
//         ...(guests && { max_guests: { [Op.gte]: guests } }),
//       },
//
//       include: [
//         {
//           model: RoomOption,
//           attributes: [],
//           where: {
//             ...(minPrice && { price: { [Op.gte]: minPrice } }),
//             ...(maxPrice && { price: { [Op.lte]: maxPrice } }),
//           },
//         },
//         {
//           model: Hotels,
//           required: true,
//           ...(distanceLiteral && {
//             where: sequelize.literal(`${distanceLiteral} <= ${radius}`),
//           }),
//         },
//         {
//           model: Photo,
//           as: "images",
//         },
//       ],
//
//       group: ["Room.id"],
//       order,
//       limit: parseInt(limit),
//       offset: parseInt(offset),
//     });
//
//     res.json(rooms);
//   } catch (e) {
//     res.status(500).json({ message: "Fetch failed" });
//   }
// };
