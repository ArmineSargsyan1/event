import express from "express";
import * as Controller from "../controllers/room.js";
import authorize from "../middlewares/authMiddlewere.js";
import validation from "../middlewares/validation.js";
import schema from "../schemas/room.Schema.js";


const router = express.Router();


router.get("/",  Controller.getRooms);

router.get("/similar", Controller.getSimilarRooms);

router.get("/:id", Controller.getRoomById);


router.get("/dashboard/stats", Controller.getRoomDashboardStats);


router.get(
  "/gallery/:roomId",
  validation(schema.getRoomGallery),
  Controller.getRoomGallery
);
export default router;
