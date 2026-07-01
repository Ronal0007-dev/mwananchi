const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const bcrypt = require('bcryptjs');

const User = sequelize.define('User', {
  id:       { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  fullName: { type: DataTypes.STRING,  allowNull: false },
  username: { type: DataTypes.STRING,  allowNull: false, unique: true },
  phoneNumber: {
    type: DataTypes.STRING, allowNull: false, unique: true
  },
  email:    { type: DataTypes.STRING, allowNull: true, unique: true, validate: { isEmail: true } },
  password: { type: DataTypes.STRING, allowNull: false },
  role:     { type: DataTypes.ENUM('admin','staff'), defaultValue: 'staff' },
  isSuperAdmin: { type: DataTypes.BOOLEAN, defaultValue: false },
  isActive:     { type: DataTypes.BOOLEAN, defaultValue: true },
  // Super admin only — used for self-service password reset via security question
  securityQuestion: { type: DataTypes.STRING,  allowNull: true },
  securityAnswer:   { type: DataTypes.STRING,  allowNull: true }   // stored hashed
}, {
  tableName: 'users',
  hooks: {
    beforeCreate: async (user) => {
      if (user.password)        user.password        = await bcrypt.hash(user.password, 10);
      if (user.securityAnswer)  user.securityAnswer  = await bcrypt.hash(user.securityAnswer.toLowerCase().trim(), 10);
    },
    beforeUpdate: async (user) => {
      if (user.changed('password'))       user.password       = await bcrypt.hash(user.password, 10);
      if (user.changed('securityAnswer') && user.securityAnswer)
        user.securityAnswer = await bcrypt.hash(user.securityAnswer.toLowerCase().trim(), 10);
    }
  }
});

User.prototype.comparePassword       = function(plain)  { return bcrypt.compare(plain, this.password); };
User.prototype.compareSecurityAnswer = function(plain)  { return bcrypt.compare(plain.toLowerCase().trim(), this.securityAnswer); };

module.exports = User;
