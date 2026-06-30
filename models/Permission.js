const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Stores per-user, per-module CRUD+print permissions (custom roles)
const Permission = sequelize.define('Permission', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  module: {
    // e.g. 'citizens', 'departments', 'users'
    type: DataTypes.STRING,
    allowNull: false
  },
  canAdd: { type: DataTypes.BOOLEAN, defaultValue: false },
  canEdit: { type: DataTypes.BOOLEAN, defaultValue: false },
  canDelete: { type: DataTypes.BOOLEAN, defaultValue: false },
  canView: { type: DataTypes.BOOLEAN, defaultValue: false },
  canPrint: { type: DataTypes.BOOLEAN, defaultValue: false }
}, {
  tableName: 'permissions',
  indexes: [
    { unique: true, fields: ['userId', 'module'] }
  ]
});

module.exports = Permission;
