require('dotenv').config();
const mysql = require('mysql2/promise');
async function check() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'erp_konveksi'
  });
  const [rows] = await conn.query("SELECT j.jur_no, d.jurd_rek_kode, r.rek_nama FROM tjurnalitem d INNER JOIN tjurnal j ON j.jur_no = d.jurd_jur_no LEFT JOIN trekening r ON r.rek_kode = d.jurd_rek_kode WHERE j.jur_no = '00-KM.2612.0002'");
  console.log(rows);
  const [cbg] = await conn.query("SELECT cbg_rek_umpenjualan FROM tcabang WHERE cbg_kode = '00'");
  console.log('Cabang 00 rek_umpenjualan:', cbg);
  await conn.end();
}
check();
