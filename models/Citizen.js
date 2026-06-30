const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Citizen = sequelize.define('Citizen', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  fullName: {
    type: DataTypes.STRING,
    allowNull: false
  },
  phoneNumber: {
    type: DataTypes.STRING,
    allowNull: false
  },
  wardId: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  streetName: {
    type: DataTypes.STRING,
    allowNull: false
  },
  complaint: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  departmentId: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  titleId: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  status: {
    type: DataTypes.ENUM('pending', 'in_progress', 'resolved'),
    defaultValue: 'pending'
  },
  createdById: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  tableName: 'citizens',
  indexes: [
    { fields: ['fullName'] },
    { fields: ['phoneNumber'] },
    { fields: ['wardId'] },
    { fields: ['departmentId'] }
  ]
});

module.exports = Citizen;
