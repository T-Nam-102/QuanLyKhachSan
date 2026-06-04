const sql = require('mssql/msnodesqlv8');

const config = {
  connectionString: "Driver={ODBC Driver 18 for SQL Server};Server=THANHNAM\\MSSQLSERVER02;Database=Hotel Management;Trusted_Connection=yes;TrustServerCertificate=yes;"
};

async function inspect() {
  try {
    const pool = await sql.connect(config);
    console.log("CONNECTED TO SQL SERVER\n");

    const result = await pool.request().query("SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS");
    
    const tables = {};
    result.recordset.forEach(col => {
      if (!tables[col.TABLE_NAME]) tables[col.TABLE_NAME] = [];
      tables[col.TABLE_NAME].push(`${col.COLUMN_NAME} (${col.DATA_TYPE})`);
    });
    console.log("Database Schema details:\n", JSON.stringify(tables, null, 2));

    pool.close();
  } catch (err) {
    console.error("MSSQL error:", err);
  }
}

inspect();
