import Reviews from "../models/Reviews.js";
import ReviewLiked from "../models/ReviewLiked.js";
import {Op, fn, col} from "sequelize";
import User from "../models/User.js";
import ReviewReplies from "../models/ReviewReplies.js";
import Hotels from "../models/Hotels.js";
import Room from "../models/Room.js";
import Booking from "../models/Booking.js";
import Restaurant from "../models/Restaurant.js";
import Socket from "../services/Socket.js";
import RestaurantReview from "../models/RestaurantReview.js";
import Notification from "../models/Notification.js";
import moment from "moment";
import FileHelper from "../services/Utils.js";



export const createReview = async (req, res, next) => {
  try {
    const userId = req.userId;
    const { booking_id, room_id, score, comment, traveller_type, rating_category, liked_features } = req.body;

    const today = moment().format("YYYY-MM-DD");

    const validBooking = await Booking.findOne({
      where: {
        id: Number(booking_id),
        user_id: userId,
        status: "confirmed",
        check_out: { [Op.lte]: today }
      },
      include: [{ model: Room, as: "room", attributes: ["id", "hotel_id"] }]
    });

    if (!validBooking) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Completed booking registry not found for this user."
      });
    }

    const hotelId = validBooking.room?.hotel_id;
    const exactStayDate = moment(validBooking.check_in).format("YYYY-MM-DD");

    const targetRoomId = room_id ? Number(room_id) : null;

    const reviewWhere = {
      hotel_id: hotelId,
      user_id: userId,
      room_id: targetRoomId,
      stay_date: exactStayDate
    };

    const existingReview = await Reviews.findOne({ where: reviewWhere });

    if (existingReview) {
      return res.status(409).json({
        success: false,
        message: "You have already submitted a review for this stay."
      });
    }

    const totalNights = moment(validBooking.check_out).diff(moment(validBooking.check_in), "day") || 1;

    const review = await Reviews.create(
      {
        score: Number(score),
        comment,
        traveller_type: traveller_type || "solo",
        stay_duration: totalNights,
        stay_date: exactStayDate,
        rating_category,
        verified: true,
        user_id: userId,
        hotel_id: hotelId,
        room_id: targetRoomId,
        liked_features: Array.isArray(liked_features)
          ? liked_features.map((f) => ({ feature: f }))
          : [],
      },
      { include: [{ model: ReviewLiked, as: "liked_features" }] }
    );


    try {
      const stats = await Reviews.findOne({
        where: { hotel_id: hotelId },
        attributes: [
          [fn("COUNT", col("id")), "count"],
          [fn("AVG", col("score")), "avgScore"],
          [fn("SUM", col("score")), "sumScore"]
        ],
        raw: true
      });

      const reviewCount = Number(stats?.count || 0);
      const avgRating = Number(Number(stats?.avgScore || 0).toFixed(2));
      const sumRating = Number(stats?.sumScore || 0);

      await Hotels.update(
        {
          review_count: reviewCount,
          rating: avgRating,
          rating_sum: sumRating
        },
        { where: { id: hotelId } }
      );

      await FileHelper.updateHotelStarsInDb(hotelId);

    } catch (dbUpdateErr) {
      console.error("Failed to dynamically recalculate hotel ratings/stars:", dbUpdateErr);
    }

    // (NOTIFICATIONS & SOCKET)

    try {
      const hotel = await Hotels.findByPk(hotelId);

      if (hotel) {
        const senderUser = await User.findByPk(userId, {
          attributes: ["userName", "profilePicture"]
        });

        const ownerId = hotel.userId || hotel.user_id;

        if (ownerId) {
          const ownerNotification = await Notification.create({
            userId: ownerId,
            type: "message",
            message: `New Guest Feedback: A user rated your property "${hotel.name}" with a score of ${score}/10.`,
            link: "/owner/reviews",
            isRead: false
          });

          const ownerPayload = {
            event: "new_notification",
            data: {
              ...ownerNotification.toJSON(),
              sender: senderUser ? {
                userName: senderUser.userName,
                profilePicture: senderUser.profilePicture
              } : null
            }
          };

          if (typeof Socket !== "undefined" && Socket && typeof Socket.emit === "function") {
            await Socket.emit(`user_${ownerId}`, ownerPayload, "new_message");
          }
        }
      }

      if (Number(score) < 5) {
        console.log("🚨 Low score alert triggered for Admin:", score);
        const adminId = 69;
        const hotelName = hotel ? hotel.name : "Hotel";

        const adminNotification = await Notification.create({
          userId: adminId,
          type: "alert",
          message: `Critical Alert: Low score review (${score}★) posted for "${hotelName}"`,
          link: "/admin/reviews",
          isRead: false
        });

        const adminPayload = {
          event: "new_notification",
          data: adminNotification.toJSON()
        };

        if (typeof Socket !== "undefined" && Socket && typeof Socket.emit === "function") {
          await Socket.emit(`user_${adminId}`, adminPayload, "new_message");
        }
      }

    } catch (notiErr) {
      console.error("Failed to push client feedback real-time notification:", notiErr);
    }


    return res.status(201).json({
      success: true,
      message: "Review verified and created successfully!",
      data: review,
    });

  } catch (error) {
    console.error("ERROR IN createReview:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};



export const getReviews = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 5,
      hotel_id,
      room_id,
      min_score,
      max_score,
      traveller_type,
      sort,
      search,
      feature,
    } = req.query;

    const pageNum = Number(page) || 1;
    const limitNum = Number(limit) || 5;
    const offset = (pageNum - 1) * limitNum;

    const where = {};

    if (hotel_id && hotel_id !== "") {
      where.hotel_id = Number(hotel_id);
    }

    if (room_id && room_id !== "") {
      where.room_id = Number(room_id);
    }

    if (feature && feature.trim() !== "" && feature !== "All features") {
      where.rating_category = feature;
    }

    if (traveller_type && traveller_type.trim() !== "") {
      where.traveller_type = traveller_type;
    }

    if ((min_score && min_score !== "") || (max_score && max_score !== "")) {
      where.score = {};
      if (min_score && min_score !== "") where.score[Op.gte] = Number(min_score);
      if (max_score && max_score !== "") where.score[Op.lte] = Number(max_score);
    }

    if (search && search.trim() !== "") {
      where[Op.or] = [
        {comment: {[Op.like]: `%${search}%`}},
        {'$user.user_name$': {[Op.like]: `%${search}%`}}
      ];
    }

    const include = [
      {
        model: User,
        as: "user",
        attributes: ["id", "userName", "profilePicture", "country"],
        required: false
      }
    ];

    let order = [["created_at", "DESC"]];

    const sortMap = {
      score_desc: ["score", "DESC"],
      score_asc: ["score", "ASC"],
      oldest: ["created_at", "ASC"],
      newest: ["created_at", "DESC"],
    };

    if (sort && sortMap[sort]) {
      order = [sortMap[sort]];
    }

    const {rows, count} = await Reviews.findAndCountAll({
      where,
      include,
      limit: limitNum,
      offset,
      order,
      distinct: true,
    });

    return res.json({
      success: true,
      data: rows,
      pages: {
        total: count,
        page: pageNum,
        pages: Math.ceil(count / limitNum),
      }
    });
  } catch (err) {
    console.error(err.message);
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};


export const getHotelReviews =
  async (req, res) => {

    try {

      const {hotel_id,} = req.params;

      const {
        page = 1,
        limit = 10,
        sort = "newest",
      } = req.query;


      const pageNum = Number(page);

      const limitNum = Number(limit);

      const offset = (pageNum - 1) * limitNum;

      let order = [["createdAt", "DESC"],];

      if (sort === "oldest") {
        order = [
          ["createdAt", "ASC"],
        ];
      }

      if (sort === "score_high") {
        order = [["score", "DESC"],];

      }

      if (sort === "score_low") {

        order = [
          ["score", "ASC"],
        ];

      }


      const {
        rows, count,} = await Reviews.findAndCountAll({

          where: {hotel_id,},
          limit: limitNum,
          offset,
          distinct: true,
          order,
          include: [
            {
              model: ReviewLiked,
              as: "liked_features",
              attributes: [
                "id",
                "feature",
              ],
            },

            {
              model:
              ReviewReplies,
              as: "replies",
              attributes: ["id", "reply", "owner_id", "is_edited", "createdAt"],

              include: [
                {
                  model: User,
                  as: "owner",
                  attributes: ["id", "name", "avatar",],
                },

              ],
            },

          ],

        });


      return res.json({

        success: true,

        data:
          rows.map(
            (review) => ({
              id:
              review.id,
              reviewer_name:
              review.reviewer_name,
              reviewer_image:
              review.reviewer_image,
              traveller_type:
              review.traveller_type,
              stay_duration:
              review.stay_duration,
              stay_date:
              review.stay_date,
              score:
                Number(
                  review.score
                ),
              comment:
              review.comment,
              verified:
              review.verified,
              createdAt:
              review.createdAt,
              likedFeatures:
                review
                  .liked_features
                  ?.map(
                    (item) =>
                      item.feature
                  ) || [],

              replies:
                review.replies?.map(
                  (reply) => ({

                    id:
                    reply.id,

                    reply:
                    reply.reply,

                    is_edited:
                    reply.is_edited,

                    createdAt:
                    reply.createdAt,

                    owner:
                    reply.owner,

                  })
                ) || [],

            })
          ),

        pagination: {
          total: count,
          page: pageNum,
          limit: limitNum,
          pages: Math.ceil(count / limitNum),
        },

      });

    } catch (e) {

      console.log("GET HOTEL REVIEWS ERROR:", e);

      return res.status(500).json({success: false, message: "Failed to fetch reviews",});

    }

  };


export const getTestimonials = async (req, res) => {
  try {
    const reviews = await Reviews.findAll({
      where: {
        verified: true,
        score: {
          [Op.gte]: 8,
        },
        comment: {
          [Op.and]: [
            {[Op.ne]: null},
            {[Op.ne]: ""}
          ]
        },
      },

      include: [
        {
          model: Hotels,
          attributes: ["id", "name"],
        },

        {
          model: User,
          as: "user",
          attributes: ["id", "user_name", "email", "profile_picture"],
        }
      ],

      attributes: [
        "id",
        "score",
        "comment",
        "created_at",
      ],

      order: [
        ["score", "DESC"],
        ["created_at", "DESC"],
      ],

      limit: 6,
    });

    res.json({
      success: true,
      data: reviews,
    });

  } catch (err) {
    res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};


export const getRatingBreakdown = async (req, res) => {
  try {
    const {hotel_id} = req.query;
    if (!hotel_id) {
      return res.status(400).json({
        success: false,
        message: "hotel_id is required",
      });
    }

    const id = Number(hotel_id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid hotel_id",
      });
    }

    const total = await Reviews.count({
      where: {hotel_id: id},
    });

    if (!total) {
      return res.json({
        success: true,
        total: 0,
        average: 0,
        breakdown: [],
      });
    }

    const rows = await Reviews.findAll({
      where: {hotel_id: id},
      attributes: [
        "score",
        [fn("COUNT", col("score")), "count"],
      ],
      group: ["score"],
      raw: true,
    });

    const breakdown = rows.map((r) => ({
      score: Number(r.score),
      count: Number(r.count),
      percent: Math.round((r.count / total) * 100),
    }));

    const avg = await Reviews.findOne({
      where: {hotel_id: id},
      attributes: [[fn("AVG", col("score")), "avg"]],
      raw: true,
    });


    const average = avg?.avg ? Number(avg.avg).toFixed(1) : "0.0";
    return res.json({
      success: true,
      total,
      average,
      breakdown,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};



//restaurant

export const createRestaurantReview = async (req, res, next) => {
  try {
    const { rating, comment, bookingId } = req.body;
    const restaurantId = req.params.id;
    const userId =  req.userId;
    // const userId =  7;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (bookingId) {
      const existingReview = await RestaurantReview.findOne({
        where: { reservation_id: bookingId }
      });
      if (existingReview) {
        return res.status(400).json({ success: false, message: "You have already left a review for this reservation." });
      }
    }

    const imageUrl = req.file ? req.file.path : null;
    const imageId = req.file ? req.file.filename : null;
    const sentimentValue = req.body.sentiment || (rating >= 4 ? 'positive' : rating <= 2 ? 'negative' : 'neutral');

    const newReview = await RestaurantReview.create({
      rating: parseInt(rating),
      comment,
      image: imageUrl,
      cloudinary_id: imageId,
      userId: userId,
      restaurantId: restaurantId,
      reservationId: bookingId,
      sentiment: sentimentValue
    });


    const restaurant = await Restaurant.findByPk(restaurantId);
    if (restaurant && restaurant.ownerId) {
      const ownerId = restaurant.ownerId;
      const message = `New review (${rating}) in "${restaurant.name}". Tone: ${sentimentValue}`;

      const notification = await Notification.create({
        userId: ownerId,
        message,
        type: "review"
      });

      await Socket.emit(`user_${ownerId}`, { message, notification }, 'new_notification');
    }

    return res.status(201).json({
      success: true,
      message: "Review successfully created.",
      data: newReview
    });

  } catch (err) {
    console.error("Error saving review:", err);
    next(err);
  }
};




















