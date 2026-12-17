const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('Activity', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  actorId: { type: DataTypes.INTEGER, allowNull: false },
  actorName: { type: DataTypes.STRING, allowNull: false },
  action: { type: DataTypes.STRING, allowNull: false },
  entity: { type: DataTypes.STRING, allowNull: false },
  entityId: { type: DataTypes.INTEGER, allowNull: true },
  fromStatus: { type: DataTypes.STRING, allowNull: true },
  toStatus: { type: DataTypes.STRING, allowNull: true },
  reason: { type: DataTypes.TEXT, allowNull: true }
}, {
  tableName: 'activities',
  updatedAt: false,
  indexes: [{ fields: ['entity', 'entityId', 'createdAt'] }]
});
