const { DataTypes } = require('sequelize');

async function ensureOptionalStreetSchema(sequelize) {
  const queryInterface = sequelize.getQueryInterface();
  const columns = await queryInterface.describeTable('citizens');
  if (!columns.streetName) throw new Error('The citizens.streetName column is missing.');
  if (!columns.streetName.allowNull) {
    await queryInterface.changeColumn('citizens', 'streetName', {
      type: DataTypes.STRING,
      allowNull: true
    });
  }
}

module.exports = ensureOptionalStreetSchema;
