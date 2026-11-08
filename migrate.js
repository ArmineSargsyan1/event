import * as Models from "./models/index.js";


(async () => {
  try {

    const list = [
      Models.User,
      Models.Newsletter,
      Models.Hotels,
      Models.Room,

      Models.Amenity,
      Models.HotelAmenity,
      Models.RoomOption,
      Models.RoomAmenities,
      Models.RoomExtra,
      Models.RoomOption,
      Models.HotelPhotos,
      Models.Accessibility,

      Models.Restaurant,

      Models.Booking,
      Models.Reservation,

      Models.LocationPoint,
      Models.Reviews,
      Models.ReviewLiked,
      Models.ReviewReplies,
      Models.Photos,
      Models.Favorites,
      Models.BookingExtra,
      Models.StripeEventLog,
      Models.Attraction,
      Models.Landmarks,

      Models.Post,
      Models.Story,
      Models.Follower,
      Models.PostLike,
      Models.PostComment,
      Models.PostCommentReply,
      Models.CommentLike,
      Models.PostTag,

      Models.StoryMention,
      Models.StoryComment,
      Models.StoryLike,
      Models.StoryView,
      Models.Message,
      Models.Notification,

      Models.RestaurantImage,
      Models.RestaurantFavorite,
      Models.RestaurantReview,
      Models.SupportMessage,
      Models.Dish,
      Models.MenuItem,

      Models.Order,
      Models.CourierProfile,
      Models.OrderItem,
      Models.Delivery
    ];


    Object.values(Models).forEach(model => {
      if (typeof model.associate === "function") {
        model.associate(Models);
      }
    });


    for (const model of list) {
      // await model.sync({alter: true});
      console.log(`${model.name} synced successfully`);

    }


  } catch (e) {
    console.error("Error:", e);
  }
})();





