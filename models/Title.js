const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Title = sequelize.define('Title', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  titleName: {
    type: DataTypes.STRING,
    allowNull: false
  },
  departmentId: {
    type: DataTypes.INTEGER,
    allowNull: false
  }
}, {
  tableName: 'titles',
  paranoid: true,
  indexes: [
    { fields: ['departmentId'] },
    { unique: true, fields: ['departmentId', 'titleName'] }
  ]
});

module.exports = Title;
