const sequelize = require('../config/database');
const User = require('./User');
const Permission = require('./Permission');
const Department = require('./Department');
const Title = require('./Title');
const Ward = require('./Ward');
const Citizen = require('./Citizen');
const Activity = require('./Activity');
const DirectorAssignment = require('./DirectorAssignment');

// User <-> Permission
User.hasMany(Permission, { foreignKey: 'userId', onDelete: 'CASCADE' });
Permission.belongsTo(User, { foreignKey: 'userId' });

// Department <-> Title
Department.hasMany(Title, { foreignKey: 'departmentId', onDelete: 'CASCADE' });
Title.belongsTo(Department, { foreignKey: 'departmentId' });

// Ward <-> Citizen
Ward.hasMany(Citizen, { foreignKey: 'wardId', onDelete: 'RESTRICT' });
Citizen.belongsTo(Ward, { foreignKey: 'wardId', onDelete: 'RESTRICT' });

// Department/Title <-> Citizen
Department.hasMany(Citizen, { foreignKey: 'departmentId' });
Citizen.belongsTo(Department, { foreignKey: 'departmentId' });

Title.hasMany(Citizen, { foreignKey: 'titleId' });
Citizen.belongsTo(Title, { foreignKey: 'titleId' });

// User <-> Citizen (created by)
User.hasMany(Citizen, { foreignKey: 'createdById' });
Citizen.belongsTo(User, { foreignKey: 'createdById', as: 'createdBy' });

DirectorAssignment.belongsTo(User, { foreignKey: 'absentDirectorId', as: 'absentDirector', constraints: false });
DirectorAssignment.belongsTo(User, { foreignKey: 'substituteDirectorId', as: 'substituteDirector', constraints: false });
Activity.belongsTo(Citizen, { foreignKey: 'entityId', as: 'citizen', constraints: false });

DirectorAssignment.findActiveForSubstitute = function (userId) {
  return this.findAll({
    where: { substituteDirectorId: userId, endedAt: null },
    include: [
      { model: User, as: 'absentDirector', attributes: ['id', 'fullName'], where: { role: 'staff' } },
      { model: User, as: 'substituteDirector', attributes: ['id'], where: { role: 'staff', isActive: true } }
    ],
    order: [['createdAt', 'DESC']]
  });
};

const models = {
  sequelize,
  User,
  Permission,
  Department,
  Title,
  Ward,
  Citizen,
  Activity,
  DirectorAssignment
};

require('../middleware/activity').registerActivityHooks(models);
module.exports = models;
