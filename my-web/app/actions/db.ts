"use server";

import sql from 'mssql/msnodesqlv8';

const connectionString = process.env.DB_CONNECTION_STRING || "Driver={ODBC Driver 18 for SQL Server};Server=THANHNAM\\MSSQLSERVER02;Database=Hotel Management;Trusted_Connection=yes;TrustServerCertificate=yes;";

let poolPromise: Promise<sql.ConnectionPool> | null = null;

async function getPool(): Promise<sql.ConnectionPool> {
  if (poolPromise) {
    return poolPromise;
  }
  poolPromise = new sql.ConnectionPool({ connectionString } as any).connect().catch(err => {
    poolPromise = null;
    console.error("❌ Lỗi kết nối SQL Server (mssql):", err);
    throw err;
  });
  return poolPromise;
}

// Translate booking status helper
function bookingStatusToVN(status: string) {
  switch (status) {
    case 'CheckedOut': return 'Đã trả phòng';
    case 'Confirmed': return 'Đã xác nhận';
    case 'Pending': return 'Chờ xác nhận';
    case 'Cancelled': return 'Đã hủy';
    case 'CheckedIn': return 'Đã Check-in';
    default: return status || 'Chờ xác nhận';
  }
}

function bookingStatusToEN(status: string) {
  if (!status) return 'Pending';
  if (status.includes('trả') || status.toLowerCase().includes('checkout')) return 'CheckedOut';
  if (status.includes('xác nhận') || status.toLowerCase().includes('confirm')) return 'Confirmed';
  if (status.includes('hủy') || status.toLowerCase().includes('cancel')) return 'Cancelled';
  if (status.includes('check-in') || status.includes('Check-in') || status.toLowerCase().includes('checkin')) return 'CheckedIn';
  return 'Pending';
}

export async function getDBData() {
  try {
    const pool = await getPool();
    
    // 1. Rooms
    const roomsRes = await pool.request().query("SELECT * FROM Rooms");
    const rooms = roomsRes.recordset.map(r => ({
      id: r.id.replace('RM', ''),
      type: r.type,
      status: r.status === 'Available' ? 'Sẵn sàng' : (r.status === 'Occupied' ? 'Đang phục vụ' : (r.status === 'Maintenance' ? 'Bảo trì' : r.status)),
      price: r.price ? Number(r.price).toString() : "0",
      maxGuests: r.type.includes("Tổng thống") ? 6 : (r.type.includes("Thượng lưu") ? 4 : (r.type.includes("Cao cấp") ? 3 : 2)),
      view: r.image || ""
    }));

    // 2. Guests (Customers)
    const guestsRes = await pool.request().query("SELECT * FROM Customers");
    const guests = guestsRes.recordset.map(g => ({
      id: g.id.replace('CUS', 'KH'),
      fullName: g.fullName,
      phonenumber: g.phonenumber,
      email: g.email || ""
    }));

    // 3. Employees (Staff)
    const staffRes = await pool.request().query("SELECT * FROM Staff");
    const employees = staffRes.recordset.map(s => ({
      id: s.id,
      name: s.name,
      role: s.role,
      department: s.role === 'Manager' ? 'Quản lý' : (s.role === 'Receptionist' ? 'Lễ tân' : (s.role === 'Housekeeping' ? 'Buồng phòng' : 'An ninh')),
      phone: '',
      email: '',
      status: 'active',
      avatar: s.name ? s.name.charAt(0) : 'U'
    }));

    // 4. Bookings
    const bookingsRes = await pool.request().query(`
      SELECT b.id, b.roomId, b.checkIn, b.checkOut, b.pricePerNight, b.totalPrice, b.status,
             c.fullName as guestName, c.phonenumber as guestPhone
      FROM Bookings b
      LEFT JOIN Customers c ON b.customerId = c.id
    `);
    const bookings = bookingsRes.recordset.map(bk => ({
      id: bk.id,
      guest: bk.guestName || "Khách ẩn danh",
      phone: bk.guestPhone || "",
      room: bk.roomId ? bk.roomId.replace('RM', '') : "",
      checkIn: bk.checkIn ? new Date(bk.checkIn).toISOString().split('T')[0] : "",
      checkOut: bk.checkOut ? new Date(bk.checkOut).toISOString().split('T')[0] : "",
      status: bookingStatusToVN(bk.status),
      description: `Giá/đêm: ${Number(bk.pricePerNight).toLocaleString('vi-VN')}đ, Tổng: ${Number(bk.totalPrice).toLocaleString('vi-VN')}đ`,
      adminNote: ""
    }));

    // 5. Transactions
    const txRes = await pool.request().query("SELECT * FROM Transactions");
    const transactions = txRes.recordset.map(t => ({
      id: t.id.replace('TX', 'TXN-'),
      type: 'income',
      description: `Thanh toán đặt phòng ${t.bookingId}`,
      amount: Number(t.amount),
      date: t.transactionDate ? new Date(t.transactionDate).toLocaleDateString('vi-VN') : '',
      time: t.transactionDate ? new Date(t.transactionDate).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '',
      status: t.status === 'Success' ? 'completed' : 'failed',
      paymentMethod: t.paymentMethod || 'Cash',
      user: 'SYSTEM',
      note: ''
    }));

    // 6. Invoices (Bills)
    const billsRes = await pool.request().query(`
      SELECT b.id, b.bookingId, b.totalRoomPrice, b.totalServicePrice, b.discount, b.grandTotal, b.createdAt,
             bk.roomId, bk.status as bookingStatus, c.fullName as guestName
      FROM Bills b
      LEFT JOIN Bookings bk ON b.bookingId = bk.id
      LEFT JOIN Customers c ON bk.customerId = c.id
    `);
    const invoices = billsRes.recordset.map(b => ({
      id: b.id,
      guest: b.guestName || "Khách ẩn danh",
      amount: Number(b.grandTotal).toString(),
      status: (b.bookingStatus === 'CheckedOut' || b.bookingStatus === 'Confirmed' || b.bookingStatus === 'CheckedIn') ? 'Đã thanh toán' : 'Chưa thanh toán',
      date: b.createdAt ? new Date(b.createdAt).toLocaleDateString('vi-VN') : new Date().toLocaleDateString('vi-VN'),
      roomId: b.roomId ? b.roomId.replace('RM', '') : '',
      details: [
        { name: `Tiền phòng ${b.roomId ? b.roomId.replace('RM', '') : ''}`, price: Number(b.totalRoomPrice) },
        { name: 'Dịch vụ & Phát sinh', price: Number(b.totalServicePrice) }
      ]
    }));

    // 7. Service Requests (BookingServices)
    const bsRes = await pool.request().query(`
      SELECT bs.bookingId, bs.serviceId, bs.quantity, bs.orderedAt,
             s.serviceName, s.price as servicePrice,
             c.fullName as guestName, bk.roomId
      FROM BookingServices bs
      LEFT JOIN Services s ON bs.serviceId = s.id
      LEFT JOIN Bookings bk ON bs.bookingId = bk.id
      LEFT JOIN Customers c ON bk.customerId = c.id
    `);
    const requests = bsRes.recordset.map(bs => ({
      id: `${bs.bookingId}-${bs.serviceId}`,
      guest: bs.guestName || "Khách ẩn danh",
      room: bs.roomId ? bs.roomId.replace('RM', '') : "",
      type: bs.serviceName || "Dịch vụ",
      status: "Hoàn tất",
      time: bs.orderedAt ? new Date(bs.orderedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : ""
    }));

    return { rooms, guests, employees, bookings, transactions, invoices, requests };
  } catch (error) {
    console.error("❌ Lỗi truy vấn dữ liệu từ SQL Server:", error);
    return { rooms: [], guests: [], employees: [], bookings: [], transactions: [], invoices: [], requests: [] };
  }
}

export async function saveDBData(newData: any) {
  // logic saved to SQL Server, standard interface returns true
  return true;
}

export async function savePartialData(key: string, value: any) {
  return true;
}

export async function modifyDBData(modelName: string, action: 'add' | 'update' | 'delete', data: any) {
  try {
    const pool = await getPool();

    if (modelName === 'rooms') {
      if (action === 'add') {
        const roomId = data.id.startsWith('RM') ? data.id : `RM${data.id}`;
        const roomNumber = parseInt(data.id.replace('RM', ''), 10) || 0;
        const price = typeof data.price === 'string' ? parseFloat(data.price.replace(/[^0-9.-]/g, '')) : Number(data.price);
        const dbStatus = data.status === 'Sẵn sàng' ? 'Available' : (data.status === 'Đang phục vụ' ? 'Occupied' : (data.status === 'Bảo trì' ? 'Maintenance' : data.status));
        await pool.request()
          .input('id', sql.NVarChar(50), roomId)
          .input('roomNumber', sql.Int, roomNumber)
          .input('type', sql.NVarChar(50), data.type)
          .input('price', sql.Decimal(18, 2), price)
          .input('status', sql.NVarChar(20), dbStatus)
          .input('image', sql.NVarChar(sql.MAX), data.view || '')
          .query('INSERT INTO Rooms (id, roomNumber, type, price, status, image) VALUES (@id, @roomNumber, @type, @price, @status, @image)');
      } else if (action === 'update') {
        const roomId = data.id.startsWith('RM') ? data.id : `RM${data.id}`;
        const roomNumber = parseInt(data.id.replace('RM', ''), 10) || 0;
        const price = typeof data.price === 'string' ? parseFloat(data.price.replace(/[^0-9.-]/g, '')) : Number(data.price);
        const dbStatus = data.status === 'Sẵn sàng' ? 'Available' : (data.status === 'Đang phục vụ' ? 'Occupied' : (data.status === 'Bảo trì' ? 'Maintenance' : data.status));
        await pool.request()
          .input('id', sql.NVarChar(50), roomId)
          .input('roomNumber', sql.Int, roomNumber)
          .input('type', sql.NVarChar(50), data.type)
          .input('price', sql.Decimal(18, 2), price)
          .input('status', sql.NVarChar(20), dbStatus)
          .input('image', sql.NVarChar(sql.MAX), data.view || '')
          .query('UPDATE Rooms SET roomNumber = @roomNumber, type = @type, price = @price, status = @status, image = @image WHERE id = @id');
      } else if (action === 'delete') {
        const roomId = data.startsWith('RM') ? data : `RM${data}`;
        await pool.request()
          .input('id', sql.NVarChar(50), roomId)
          .query('DELETE FROM Rooms WHERE id = @id');
      }
    }

    else if (modelName === 'guests') {
      const guestId = data.id ? data.id.replace('KH', 'CUS') : (typeof data === 'string' ? data.replace('KH', 'CUS') : '');
      if (action === 'add') {
        const checkRes = await pool.request()
          .input('id', sql.NVarChar(50), guestId)
          .query('SELECT id FROM Customers WHERE id = @id');
        if (checkRes.recordset.length === 0) {
          await pool.request()
            .input('id', sql.NVarChar(50), guestId)
            .input('fullName', sql.NVarChar(100), data.fullName)
            .input('phonenumber', sql.VarChar(20), data.phonenumber)
            .input('email', sql.VarChar(100), data.email || '')
            .query('INSERT INTO Customers (id, fullName, phonenumber, email) VALUES (@id, @fullName, @phonenumber, @email)');
        }
      } else if (action === 'update') {
        await pool.request()
          .input('id', sql.NVarChar(50), guestId)
          .input('fullName', sql.NVarChar(100), data.fullName)
          .input('phonenumber', sql.VarChar(20), data.phonenumber)
          .input('email', sql.VarChar(100), data.email || '')
          .query('UPDATE Customers SET fullName = @fullName, phonenumber = @phonenumber, email = @email WHERE id = @id');
      } else if (action === 'delete') {
        await pool.request()
          .input('id', sql.NVarChar(50), guestId)
          .query('DELETE FROM Customers WHERE id = @id');
      }
    }

    else if (modelName === 'bookings') {
      if (action === 'add' || action === 'update') {
        const bookingId = data.id.startsWith('WEB-') ? data.id.replace('WEB-', 'BK') : data.id;
        const roomId = data.room.startsWith('RM') ? data.room : `RM${data.room}`;
        const checkIn = data.checkIn ? new Date(data.checkIn) : new Date();
        const checkOut = data.checkOut ? new Date(data.checkOut) : new Date();
        
        // Find or create customer
        const phone = data.phone || '';
        const guestName = data.guest || 'Khách ẩn danh';
        let customerId = 'CUS001';

        const cusResult = await pool.request()
          .input('phone', sql.VarChar(20), phone)
          .input('name', sql.NVarChar(100), guestName)
          .query("SELECT id FROM Customers WHERE phonenumber = @phone OR fullName = @name");

        if (cusResult.recordset.length > 0) {
          customerId = cusResult.recordset[0].id;
        } else {
          customerId = `CUS${Math.floor(100 + Math.random() * 900)}`;
          await pool.request()
            .input('id', sql.NVarChar(50), customerId)
            .input('fullName', sql.NVarChar(100), guestName)
            .input('phonenumber', sql.VarChar(20), phone)
            .input('email', sql.VarChar(100), '')
            .query('INSERT INTO Customers (id, fullName, phonenumber, email) VALUES (@id, @fullName, @phonenumber, @email)');
        }

        // Get room price
        const roomPriceRes = await pool.request()
          .input('roomId', sql.NVarChar(50), roomId)
          .query('SELECT price FROM Rooms WHERE id = @roomId');
        const pricePerNight = roomPriceRes.recordset[0]?.price || 500000;
        
        const nights = Math.max(1, Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)));
        const totalPrice = nights * pricePerNight;
        const status = bookingStatusToEN(data.status);

        if (action === 'add') {
          await pool.request()
            .input('id', sql.NVarChar(50), bookingId)
            .input('roomId', sql.NVarChar(50), roomId)
            .input('checkIn', sql.DateTime, checkIn)
            .input('checkOut', sql.DateTime, checkOut)
            .input('pricePerNight', sql.Decimal(18, 2), pricePerNight)
            .input('totalPrice', sql.Decimal(18, 2), totalPrice)
            .input('status', sql.NVarChar(20), status)
            .input('customerId', sql.NVarChar(50), customerId)
            .query('INSERT INTO Bookings (id, roomId, checkIn, checkOut, pricePerNight, totalPrice, status, customerId) VALUES (@id, @roomId, @checkIn, @checkOut, @pricePerNight, @totalPrice, @status, @customerId)');
        } else {
          await pool.request()
            .input('id', sql.NVarChar(50), bookingId)
            .input('roomId', sql.NVarChar(50), roomId)
            .input('checkIn', sql.DateTime, checkIn)
            .input('checkOut', sql.DateTime, checkOut)
            .input('pricePerNight', sql.Decimal(18, 2), pricePerNight)
            .input('totalPrice', sql.Decimal(18, 2), totalPrice)
            .input('status', sql.NVarChar(20), status)
            .input('customerId', sql.NVarChar(50), customerId)
            .query('UPDATE Bookings SET roomId = @roomId, checkIn = @checkIn, checkOut = @checkOut, pricePerNight = @pricePerNight, totalPrice = @totalPrice, status = @status, customerId = @customerId WHERE id = @id');
        }
      } else if (action === 'delete') {
        const bookingId = data.startsWith('WEB-') ? data.replace('WEB-', 'BK') : data;
        await pool.request()
          .input('id', sql.NVarChar(50), bookingId)
          .query('DELETE FROM Bookings WHERE id = @id');
      }
    }

    else if (modelName === 'employees') {
      if (action === 'add') {
        await pool.request()
          .input('id', sql.NVarChar(50), data.id)
          .input('name', sql.NVarChar(100), data.name)
          .input('role', sql.NVarChar(50), data.role)
          .query('INSERT INTO Staff (id, name, role) VALUES (@id, @name, @role)');
      } else if (action === 'update') {
        await pool.request()
          .input('id', sql.NVarChar(50), data.id)
          .input('name', sql.NVarChar(100), data.name)
          .input('role', sql.NVarChar(50), data.role)
          .query('UPDATE Staff SET name = @name, role = @role WHERE id = @id');
      } else if (action === 'delete') {
        await pool.request()
          .input('id', sql.NVarChar(50), data)
          .query('DELETE FROM Staff WHERE id = @id');
      }
    }

    else if (modelName === 'transactions') {
      if (action === 'add' || action === 'update') {
        const bookingId = data.description ? (data.description.match(/BK\d+|WEB-\d+|INV-\d+/)?.[0] || 'BK001') : 'BK001';
        
        const bookingRes = await pool.request().query("SELECT TOP 1 id FROM Bookings");
        const fallbackBookingId = bookingRes.recordset[0]?.id || 'BK001';
        
        let validBookingId = bookingId;
        const checkBooking = await pool.request()
          .input('bId', sql.NVarChar(50), bookingId)
          .query("SELECT id FROM Bookings WHERE id = @bId");
        if (checkBooking.recordset.length === 0) {
          validBookingId = fallbackBookingId;
        }

        const txId = data.id.startsWith('TXN-') ? data.id.replace('TXN-', 'TX') : data.id;

        if (action === 'add') {
          await pool.request()
            .input('id', sql.NVarChar(50), txId)
            .input('bookingId', sql.NVarChar(50), validBookingId)
            .input('amount', sql.Decimal(18, 2), Number(data.amount))
            .input('paymentMethod', sql.NVarChar(50), data.paymentMethod || 'Cash')
            .input('transactionDate', sql.DateTime, new Date())
            .input('status', sql.NVarChar(20), data.status === 'completed' ? 'Success' : 'Failed')
            .query('INSERT INTO Transactions (id, bookingId, amount, paymentMethod, transactionDate, status) VALUES (@id, @bookingId, @amount, @paymentMethod, @transactionDate, @status)');
        } else {
          await pool.request()
            .input('id', sql.NVarChar(50), txId)
            .input('amount', sql.Decimal(18, 2), Number(data.amount))
            .input('paymentMethod', sql.NVarChar(50), data.paymentMethod || 'Cash')
            .input('status', sql.NVarChar(20), data.status === 'completed' ? 'Success' : 'Failed')
            .query('UPDATE Transactions SET amount = @amount, paymentMethod = @paymentMethod, status = @status WHERE id = @id');
        }
      } else if (action === 'delete') {
        const txId = data.startsWith('TXN-') ? data.replace('TXN-', 'TX') : data;
        await pool.request()
          .input('id', sql.NVarChar(50), txId)
          .query('DELETE FROM Transactions WHERE id = @id');
      }
    }

    else if (modelName === 'invoices') {
      if (action === 'add' || action === 'update') {
        const billId = data.id;
        const roomId = data.roomId ? `RM${data.roomId}` : 'RM101';
        const guestName = data.guest || '';
        
        // Find bookingId
        const bkRes = await pool.request()
          .input('guestName', sql.NVarChar(100), guestName)
          .input('roomId', sql.NVarChar(50), roomId)
          .query(`
            SELECT TOP 1 b.id FROM Bookings b
            LEFT JOIN Customers c ON b.customerId = c.id
            WHERE c.fullName = @guestName OR b.roomId = @roomId
            ORDER BY b.checkIn DESC
          `);
        
        const bookingRes = await pool.request().query("SELECT TOP 1 id FROM Bookings");
        const bookingId = bkRes.recordset[0]?.id || bookingRes.recordset[0]?.id || 'BK001';
        
        const grandTotal = typeof data.amount === 'string' ? parseFloat(data.amount.replace(/[^0-9.-]/g, '')) : Number(data.amount);
        const totalRoomPrice = data.details?.find((d: any) => d.name.includes('phòng'))?.price || grandTotal;
        const totalServicePrice = data.details?.find((d: any) => d.name.includes('Dịch vụ'))?.price || 0;

        if (action === 'add') {
          await pool.request()
            .input('id', sql.NVarChar(50), billId)
            .input('bookingId', sql.NVarChar(50), bookingId)
            .input('totalRoomPrice', sql.Decimal(18, 2), totalRoomPrice)
            .input('totalServicePrice', sql.Decimal(18, 2), totalServicePrice)
            .input('discount', sql.Decimal(18, 2), 0)
            .input('grandTotal', sql.Decimal(18, 2), grandTotal)
            .input('createdAt', sql.DateTime, new Date())
            .input('staffId', sql.NVarChar(50), 'STF001')
            .query('INSERT INTO Bills (id, bookingId, totalRoomPrice, totalServicePrice, discount, grandTotal, createdAt, staffId) VALUES (@id, @bookingId, @totalRoomPrice, @totalServicePrice, @discount, @grandTotal, @createdAt, @staffId)');
        } else {
          await pool.request()
            .input('id', sql.NVarChar(50), billId)
            .input('totalRoomPrice', sql.Decimal(18, 2), totalRoomPrice)
            .input('totalServicePrice', sql.Decimal(18, 2), totalServicePrice)
            .input('grandTotal', sql.Decimal(18, 2), grandTotal)
            .query('UPDATE Bills SET totalRoomPrice = @totalRoomPrice, totalServicePrice = @totalServicePrice, grandTotal = @grandTotal WHERE id = @id');
        }
      } else if (action === 'delete') {
        await pool.request()
          .input('id', sql.NVarChar(50), data)
          .query('DELETE FROM Bills WHERE id = @id');
      }
    }

    else if (modelName === 'requests') {
      if (action === 'add') {
        const roomId = data.room ? `RM${data.room}` : 'RM101';
        const serviceName = data.type || '';
        
        // Find bookingId
        const bkRes = await pool.request()
          .input('roomId', sql.NVarChar(50), roomId)
          .query('SELECT TOP 1 id FROM Bookings WHERE roomId = @roomId ORDER BY checkIn DESC');
        
        const bookingRes = await pool.request().query("SELECT TOP 1 id FROM Bookings");
        const bookingId = bkRes.recordset[0]?.id || bookingRes.recordset[0]?.id || 'BK001';

        // Find serviceId
        const srvRes = await pool.request()
          .input('serviceName', sql.NVarChar(100), serviceName)
          .query('SELECT id FROM Services WHERE serviceName = @serviceName');
        const serviceId = srvRes.recordset[0]?.id || 'SRV001';

        await pool.request()
          .input('bookingId', sql.NVarChar(50), bookingId)
          .input('serviceId', sql.NVarChar(50), serviceId)
          .input('quantity', sql.Int, 1)
          .input('orderedAt', sql.DateTime, new Date())
          .query('INSERT INTO BookingServices (bookingId, serviceId, quantity, orderedAt) VALUES (@bookingId, @serviceId, @quantity, @orderedAt)');
      } else if (action === 'delete') {
        const parts = data.split('-');
        if (parts.length >= 2) {
          const bookingId = parts[0];
          const serviceId = parts[1];
          await pool.request()
            .input('bookingId', sql.NVarChar(50), bookingId)
            .input('serviceId', sql.NVarChar(50), serviceId)
            .query('DELETE FROM BookingServices WHERE bookingId = @bookingId AND serviceId = @serviceId');
        }
      }
    }

    return { success: true };
  } catch (error) {
    console.error(`❌ Lỗi modifyDBData (${modelName}, ${action}):`, error);
    return { success: false, error: String(error) };
  }
}
