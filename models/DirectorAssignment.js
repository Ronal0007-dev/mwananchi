const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('DirectorAssignment', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  absentDirectorId: { type: DataTypes.INTEGER, allowNull: false },
  substituteDirectorId: { type: DataTypes.INTEGER, allowNull: false },
  endedAt: { type: DataTypes.DATE, allowNull: true }
}, {
  tableName: 'director_assignments',
  indexes: [
    { fields: ['absentDirectorId', 'endedAt'] },
    { fields: ['substituteDirectorId', 'endedAt'] }
  ]
});
