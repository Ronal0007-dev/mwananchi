const sequelize = require('../config/database');
const User = require('./User');
const Permission = require('./Permission');
const Department = require('./Department');
const Title = require('./Title');
const Ward = require('./Ward');
const Citizen = require('./Citizen');

// User <-> Permission
User.hasMany(Permission, { foreignKey: 'userId', onDelete: 'CASCADE' });
Permission.belongsTo(User, { foreignKey: 'userId' });

// Department <-> Title
Department.hasMany(Title, { foreignKey: 'departmentId', onDelete: 'CASCADE' });
Title.belongsTo(Department, { foreignKey: 'departmentId' });

// Ward <-> Citizen
Ward.hasMany(Citizen, { foreignKey: 'wardId' });
Citizen.belongsTo(Ward, { foreignKey: 'wardId' });

// Department/Title <-> Citizen
Department.hasMany(Citizen, { foreignKey: 'departmentId' });
Citizen.belongsTo(Department, { foreignKey: 'departmentId' });

Title.hasMany(Citizen, { foreignKey: 'titleId' });
Citizen.belongsTo(Title, { foreignKey: 'titleId' });

// User <-> Citizen (created by)
User.hasMany(Citizen, { foreignKey: 'createdById' });
Citizen.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy' });

module.exports = {
  sequelize,
  User,
  Permission,
  Department,
  Title,
  Ward,
  Citizen
};
