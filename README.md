# Stock Broker Client Web Dashboard

A real-time stock broker dashboard application with user authentication, stock subscriptions, and live price updates.

## Features

- ✅ User authentication (login/register with email)
- ✅ Subscribe to supported stocks (GOOG, TSLA, AMZN, META, NVDA)
- ✅ Real-time stock price updates via WebSockets
- ✅ Multi-user support with independent dashboards
- ✅ Beautiful, modern UI with Tailwind CSS

## Tech Stack

### Backend
- **Node.js** with Express
- **Socket.io** for real-time WebSocket communication
- **SQLite** for database
- **JWT** for authentication
- **bcryptjs** for password hashing

### Frontend
- **React** with TypeScript
- **Socket.io Client** for real-time updates
- **Axios** for API calls
- **Tailwind CSS** for styling

## Installation

1. Install all dependencies:
```bash
npm run install-all
```

2. Start the development servers (backend and frontend):
```bash
npm run dev
```

The application will be available at:
- Frontend: http://localhost:3000
- Backend API: http://localhost:5000

## Usage

1. **Register/Login**: Create an account or login with your email
2. **Subscribe to Stocks**: Click "Subscribe" on any available stock
3. **View Real-time Prices**: Subscribed stocks will show live price updates every second
4. **Multi-user**: Open multiple browser windows/tabs with different accounts to see independent dashboards

## Project Structure

```
stock-broker-dashboard/
├── server/
│   ├── server.js          # Express server with Socket.io
│   └── package.json
├── client/
│   ├── src/
│   │   ├── components/    # React components
│   │   ├── api.ts         # API client
│   │   └── App.tsx        # Main app component
│   └── package.json
└── package.json           # Root package.json
```

## API Endpoints

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `GET /api/stocks/supported` - Get list of supported stocks
- `GET /api/stocks/subscriptions` - Get user's subscriptions
- `POST /api/stocks/subscribe` - Subscribe to a stock
- `DELETE /api/stocks/unsubscribe` - Unsubscribe from a stock

## WebSocket Events

- `stockUpdate` - Real-time stock price updates
- `subscriptions` - User's current subscriptions

## Notes

- Stock prices are simulated using random number generation
- Prices update every second
- Each user can have independent stock subscriptions
- The database is stored in `server/stock_broker.db`

