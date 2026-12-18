import express from "express";
import authorize from "../middlewares/authMiddlewere.js";
import * as paymentController from "../controllers/payment.js";


const router = express.Router();

router.get(
  "/",
(req, res) =>
    res.render(
      "payment",
      {
        status: "info",
      }
    )
);

router.get(
  "/payment-success",
  (req, res) =>
    res.render(
      "payment",
      {
        status: "success",
      }
    )
);

router.get(
  "/payment-cancel",
  (req, res) =>
    res.render(
      "payment",
      {
        status: "cancel",
      }
    )
);


router.post(
  "/create-booking-session",
  authorize,
  paymentController.createBookingSession
);





///restaurant
router.post(
  "/create-restaurant-session",
  authorize,
  paymentController.createRestaurantOrder
);

router.post("/:orderId/confirm-payment", authorize, paymentController.confirmOrderPayment);

router.post("/webhook-restaurant", express.raw({ type: "application/json" }), paymentController.stripeRestaurantWebhook);

export default router;
