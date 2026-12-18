import express from 'express';
import * as Controller from "../controllers/restaurant.js";
import {addMenuItem, deleteMenuItem, updateMenuItem} from "../controllers/menuItem.js";
import {getBusinessChats} from "../controllers/supportMessageController.js";
import authorize from "../middlewares/authMiddlewere.js";

const router = express.Router();

router.get('/',
  authorize,
  Controller.getAllRestaurants);

router.get('/hotel-restaurant',authorize,  Controller.getHotelRestaurant);
router.get('/support/chats', authorize, getBusinessChats);
router.get('/invoice/final/:booking_id', authorize, Controller.getFinalInvoice);
router.get('/nearby',
  authorize,
  // validate(nearbyQuerySchema, 'query'),
  Controller.getNearbyPage);

router.get('/my-orders', authorize, Controller.getMyRestaurantOrders);
router.get('/orders/:orderId/delivery', authorize, Controller.getOrderDeliveryDetails);


router.get('/:id', authorize, Controller.getOne);

router.post('/create', Controller.create);
router.put('/update/:id', Controller.update);
router.delete('/delete/:id', Controller.remove);

router.get("/:restaurantId/nearby-hotels", authorize, Controller.getNearbyHotels);


router.post('/menu-item/add', authorize, addMenuItem);
router.put('/menu-item/update/:id', authorize, updateMenuItem);
router.delete('/menu-item/delete/:id', authorize, deleteMenuItem);

export default router;
