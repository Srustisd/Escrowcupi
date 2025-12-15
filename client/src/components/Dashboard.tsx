import React, { useState, useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { stocksAPI, User } from '../api';

interface DashboardProps {
  user: User;
  onLogout: () => void;
}

interface StockPrice {
  ticker: string;
  price: number;
  change: number;
  changePercent: number;
}

const Dashboard: React.FC<DashboardProps> = ({ user, onLogout }) => {
  const [supportedStocks, setSupportedStocks] = useState<string[]>([]);
  const [subscriptions, setSubscriptions] = useState<string[]>([]);
  const [stockPrices, setStockPrices] = useState<Map<string, StockPrice>>(new Map());
  const [socket, setSocket] = useState<Socket | null>(null);
  const [loading, setLoading] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [priceAnimations, setPriceAnimations] = useState<Map<string, 'up' | 'down' | null>>(new Map());
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Determine Socket.io server URL
  const socketUrl =
    process.env.REACT_APP_SOCKET_URL ||
    (process.env.REACT_APP_API_URL
      ? process.env.REACT_APP_API_URL.replace(/\/api$/, '')
      : 'http://localhost:5000');

  useEffect(() => {
    // Initialize socket connection
    const token = localStorage.getItem('token');
    const newSocket = io(socketUrl, {
      auth: { token },
    });

    newSocket.on('connect', () => {
      console.log('Connected to server');
      setIsConnected(true);
    });

    newSocket.on('subscriptions', (tickers: string[]) => {
      setSubscriptions(tickers);
      setLoading(false);
    });

    newSocket.on('stockUpdate', (data: StockPrice) => {
      setStockPrices((prev) => {
        const newMap = new Map(prev);
        const oldPrice = newMap.get(data.ticker);
        
        // Determine animation direction
        if (oldPrice) {
          const direction = data.price > oldPrice.price ? 'up' : 'down';
          setPriceAnimations((animMap) => {
            const newAnimMap = new Map(animMap);
            newAnimMap.set(data.ticker, direction);
            // Clear animation after 1 second
            setTimeout(() => {
              setPriceAnimations((a) => {
                const cleared = new Map(a);
                cleared.delete(data.ticker);
                return cleared;
              });
            }, 1000);
            return newAnimMap;
          });
        }
        
        newMap.set(data.ticker, data);
        return newMap;
      });
    });

    newSocket.on('disconnect', () => {
      console.log('Disconnected from server');
      setIsConnected(false);
    });

    newSocket.on('connect_error', () => {
      setIsConnected(false);
    });

    setSocket(newSocket);

    // Load supported stocks
    stocksAPI.getSupported().then(setSupportedStocks);

    return () => {
      newSocket.close();
    };
  }, []);

  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleSubscribe = async (ticker: string) => {
    try {
      await stocksAPI.subscribe(ticker);
      setSubscriptions((prev) => {
        if (!prev.includes(ticker)) {
          return [...prev, ticker];
        }
        return prev;
      });
      showNotification('success', `Successfully subscribed to ${ticker}`);
      // Refresh subscriptions from server
      if (socket) {
        socket.emit('refreshSubscriptions');
      }
    } catch (error: any) {
      const errorMsg = error.response?.data?.error || 'Failed to subscribe. Please try again.';
      showNotification('error', errorMsg);
    }
  };

  const handleUnsubscribe = async (ticker: string) => {
    try {
      await stocksAPI.unsubscribe(ticker);
      setSubscriptions((prev) => prev.filter((t) => t !== ticker));
      setStockPrices((prev) => {
        const newMap = new Map(prev);
        newMap.delete(ticker);
        return newMap;
      });
      showNotification('success', `Unsubscribed from ${ticker}`);
      // Refresh subscriptions from server
      if (socket) {
        socket.emit('refreshSubscriptions');
      }
    } catch (error: any) {
      const errorMsg = error.response?.data?.error || 'Failed to unsubscribe. Please try again.';
      showNotification('error', errorMsg);
    }
  };

  const formatPrice = (price: number) => {
    return price.toFixed(2);
  };

  const formatChange = (change: number, changePercent: number) => {
    const sign = change >= 0 ? '+' : '';
    return `${sign}${change.toFixed(2)} (${sign}${changePercent.toFixed(2)}%)`;
  };

  return (
    <div className="min-h-screen p-6">
      {/* Notification Toast */}
      {notification && (
        <div className="fixed top-4 right-4 z-50 animate-slide-in">
          <div
            className={`px-6 py-4 rounded-lg shadow-2xl flex items-center gap-3 ${
              notification.type === 'success'
                ? 'bg-green-500/90 text-white'
                : 'bg-red-500/90 text-white'
            }`}
          >
            <span className="text-xl">
              {notification.type === 'success' ? '✓' : '⚠️'}
            </span>
            <span className="font-semibold">{notification.message}</span>
            <button
              onClick={() => setNotification(null)}
              className="ml-2 text-white/80 hover:text-white"
            >
              ×
            </button>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white/10 backdrop-blur-lg rounded-xl shadow-xl p-6 mb-6 border border-white/20">
          <div className="flex justify-between items-center">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-3xl font-bold text-white">Stock Dashboard</h1>
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-green-400' : 'bg-red-400'} animate-pulse`}></div>
                  <span className={`text-sm ${isConnected ? 'text-green-400' : 'text-red-400'}`}>
                    {isConnected ? 'Connected' : 'Disconnected'}
                  </span>
                </div>
              </div>
              <p className="text-gray-300">Welcome, {user.email}</p>
            </div>
            <button
              onClick={onLogout}
              className="px-6 py-2 bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-lg transition-all duration-200 font-semibold shadow-lg hover:shadow-xl"
            >
              Logout
            </button>
          </div>
        </div>

        {/* Subscribed Stocks */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-white">My Subscriptions</h2>
            {subscriptions.length > 0 && isConnected && (
              <div className="flex items-center gap-2 text-sm text-gray-300">
                <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
                <span>Live updates active</span>
              </div>
            )}
          </div>
          {loading ? (
            <div className="text-gray-300">Loading subscriptions...</div>
          ) : subscriptions.length === 0 ? (
            <div className="bg-white/10 backdrop-blur-lg rounded-xl p-8 text-center border border-white/20">
              <div className="text-6xl mb-4">📊</div>
              <p className="text-gray-300 text-lg mb-2">No subscriptions yet.</p>
              <p className="text-gray-400 text-sm">Subscribe to stocks below to see real-time price updates!</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {subscriptions.map((ticker) => {
                const priceData = stockPrices.get(ticker);
                return (
                  <div
                    key={ticker}
                    className="bg-white/10 backdrop-blur-lg rounded-xl p-6 border border-white/20 hover:bg-white/15 transition-all shadow-lg"
                  >
                    <div className="flex justify-between items-start mb-4">
                      <h3 className="text-2xl font-bold text-white">{ticker}</h3>
                      <button
                        onClick={() => handleUnsubscribe(ticker)}
                        className="text-red-400 hover:text-red-300 active:scale-95 text-sm font-semibold transition-all duration-200"
                        title="Unsubscribe from this stock"
                      >
                        Unsubscribe
                      </button>
                    </div>
                    {priceData ? (
                      <div>
                        <div 
                          className={`text-3xl font-bold text-white mb-2 transition-all duration-300 ${
                            priceAnimations.get(ticker) === 'up' ? 'text-green-400 scale-110' :
                            priceAnimations.get(ticker) === 'down' ? 'text-red-400 scale-110' :
                            'text-white'
                          }`}
                        >
                          ${formatPrice(priceData.price)}
                        </div>
                        <div
                          className={`text-lg font-semibold flex items-center gap-2 ${
                            priceData.change >= 0 ? 'text-green-400' : 'text-red-400'
                          }`}
                        >
                          {priceData.change >= 0 ? '↑' : '↓'} {formatChange(priceData.change, priceData.changePercent)}
                        </div>
                        <div className="text-xs text-gray-400 mt-2">
                          Live updates every second
                        </div>
                      </div>
                    ) : (
                      <div className="text-gray-400 flex items-center gap-2">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                        Waiting for price update...
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Available Stocks */}
        <div>
          <h2 className="text-2xl font-bold text-white mb-4">Available Stocks</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            {supportedStocks.map((ticker) => {
              const isSubscribed = subscriptions.includes(ticker);
              return (
                <div
                  key={ticker}
                  className="bg-white/10 backdrop-blur-lg rounded-xl p-6 border border-white/20 hover:bg-white/15 transition-all shadow-lg"
                >
                  <div className="text-center">
                    <h3 className="text-2xl font-bold text-white mb-4">{ticker}</h3>
                    {isSubscribed ? (
                      <div className="flex flex-col items-center gap-2">
                        <div className="text-green-400 font-semibold flex items-center gap-1">
                          <span>✓</span> Subscribed
                        </div>
                        <button
                          onClick={() => handleUnsubscribe(ticker)}
                          className="text-xs text-red-400 hover:text-red-300 transition-colors"
                        >
                          Unsubscribe
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleSubscribe(ticker)}
                        className="w-full bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-semibold py-2 px-4 rounded-lg transition-all duration-200 shadow-lg hover:shadow-xl"
                        title={`Subscribe to ${ticker} for real-time price updates`}
                      >
                        Subscribe
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;

