const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Citizen = sequelize.define('Citizen', {
  id:          { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  fullName:    { type: DataTypes.STRING,  allowNull: false },
  phoneNumber: { type: DataTypes.STRING,  allowNull: false },
  wardId:      { type: DataTypes.INTEGER, allowNull: false },
  streetName:  { type: DataTypes.STRING,  allowNull: true },
  complaint:   { type: DataTypes.TEXT,    allowNull: true  },
  departmentId:{ type: DataTypes.INTEGER, allowNull: true  },
  titleId:     { type: DataTypes.INTEGER, allowNull: true  },
  status: {
    type: DataTypes.ENUM('pending', 'in_progress', 'resolved'),
    defaultValue: 'pending'
  },
  // Stores the filename (not path) of the uploaded signed consent form.
  // Only populated when status is 'resolved' and admin has uploaded the file.
  consentForm: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null
  },
  // Original name of the uploaded file — displayed in the UI
  consentFormOriginalName: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: null
  },
  // When the consent form was uploaded
  consentUploadedAt: {
    type: DataTypes.DATE,
    allowNull: true,
    defaultValue: null
  },
  createdById: { type: DataTypes.INTEGER, allowNull: true }
}, {
  tableName: 'citizens',
  paranoid: true,
  indexes: [
    { fields: ['fullName'] },
    { fields: ['phoneNumber'] },
    { fields: ['wardId'] },
    { fields: ['departmentId'] }
  ]
});

module.exports = Citizen;
