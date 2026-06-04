import { getDBData } from '../app/actions/db';

async function test() {
  try {
    console.log("Invoking getDBData()...");
    const data = await getDBData();
    console.log("SUCCESS! Retrieved data fields:");
    console.log("Rooms count:", data.rooms?.length);
    console.log("Guests count:", data.guests?.length);
    console.log("Employees count:", data.employees?.length);
    console.log("Bookings count:", data.bookings?.length);
    console.log("Transactions count:", data.transactions?.length);
    console.log("Invoices count:", data.invoices?.length);
    console.log("Requests count:", data.requests?.length);
    
    if (data.rooms?.length > 0) {
      console.log("\nSample Room:", data.rooms[0]);
    }
    if (data.bookings?.length > 0) {
      console.log("\nSample Booking:", data.bookings[0]);
    }
  } catch (err) {
    console.error("Error running test:", err);
  }
}

test();
