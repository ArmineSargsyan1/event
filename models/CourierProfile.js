import { Model, DataTypes } from "sequelize";
import sequelize from "../clients/db.sequelize.mysql.js";

class CourierProfile extends Model {
  static associate(models) {
    CourierProfile.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user",
      onDelete: "CASCADE",
    });
  }
}

CourierProfile.init(
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      unique: true,
    },
    transportType: {
      type: DataTypes.ENUM("foot", "bicycle", "scooter", "car"),
      allowNull: false,
      defaultValue: "foot",
    },
    status: {
      type: DataTypes.ENUM("offline", "online", "busy"),
      allowNull: false,
      defaultValue: "offline",
    },
    currentLatitude: {
      type: DataTypes.DECIMAL(10, 8),
      allowNull: true,
      validate: { min: -90, max: 90 },
    },
    currentLongitude: {
      type: DataTypes.DECIMAL(11, 8),
      allowNull: true,
      validate: { min: -180, max: 180 },
    },
    balance: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0.0,
    },
  },
  {
    sequelize,
    modelName: "CourierProfile",
    tableName: "courier_profiles",
    timestamps: true,
    underscored: true,
  }
);

export default CourierProfile;
