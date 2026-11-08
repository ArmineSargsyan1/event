import { Model, DataTypes } from "sequelize";
import sequelize from "../clients/db.sequelize.mysql.js";

class Delivery extends Model {
  static associate(models) {
    Delivery.belongsTo(models.Order, {
      foreignKey: "order_id",
      as: "order",
      onDelete: "SET NULL",
    });

    Delivery.belongsTo(models.User, {
      foreignKey: "courier_id",
      as: "courier",
      onDelete: "SET NULL",
    });
  }
}

Delivery.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    orderId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    courierId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM(
        "searching",
        "accepted",
        "arrived_at_pickup",
        "picked_up",
        "delivered",
        "cancelled"
      ),
      allowNull: false,
      defaultValue: "searching",
    },
    pickupAddress: {
      type: DataTypes.STRING(500),
      allowNull: false,
    },
    pickupLatitude: {
      type: DataTypes.DECIMAL(10, 8),
      allowNull: false,
    },
    pickupLongitude: {
      type: DataTypes.DECIMAL(11, 8),
      allowNull: false,
    },
    dropOffAddress: {
      type: DataTypes.STRING(500),
      allowNull: false,
    },
    dropOffLatitude: {
      type: DataTypes.DECIMAL(10, 8),
      allowNull: false,
    },
    dropOffLongitude: {
      type: DataTypes.DECIMAL(11, 8),
      allowNull: false,
    },
    deliveryFee: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0.0,
    },
  },
  {
    sequelize,
    modelName: "Delivery",
    tableName: "deliveries",
    timestamps: true,
    underscored: true,
  }
);

export default Delivery;
