const { DataTypes } = require('sequelize');

async function ensureRecycleBinSchema(sequelize) {
  const queryInterface = sequelize.getQueryInterface();
  for (const table of ['wards', 'departments', 'titles', 'citizens']) {
    const columns = await queryInterface.describeTable(table);
    if (!columns.deletedAt) {
      await queryInterface.addColumn(table, 'deletedAt', {
        type: DataTypes.DATE,
        allowNull: true
      });
    }
  }
}

module.exports = ensureRecycleBinSchema;
