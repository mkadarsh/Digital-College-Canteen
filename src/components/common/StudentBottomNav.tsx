import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, UtensilsCrossed, ShoppingCart, ClipboardList, User } from 'lucide-react';
import { useCart } from '../../context/CartContext';

const STUDENT_PATHS = ['/', '/menu', '/student/orders', '/profile'];

export const StudentBottomNav: React.FC = () => {
  const location = useLocation();
  const { totalCount, setIsCartOpen } = useCart();

  const isStudentRoute =
    STUDENT_PATHS.includes(location.pathname) ||
    location.pathname.startsWith('/student/orders');

  if (!isStudentRoute) return null;

  const isHome = location.pathname === '/';
  const isMenu = location.pathname === '/menu';
  const isOrders = location.pathname.startsWith('/student/orders');
  const isProfile = location.pathname === '/profile';

  return (
    <nav
      aria-label="Student mobile navigation"
      className="md:hidden print:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2EAF4]"
    >
      <div className="grid grid-cols-5 h-14 items-center max-w-lg mx-auto">
        <Link
          to="/"
          className={`flex flex-col items-center justify-center h-full text-[11px] font-semibold transition ${
            isHome ? 'text-[#0A66D6]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <Home className="w-5 h-5" strokeWidth={isHome ? 2.4 : 1.8} />
          <span className="mt-0.5 leading-none">Home</span>
        </Link>

        <Link
          to="/menu"
          className={`flex flex-col items-center justify-center h-full text-[11px] font-semibold transition ${
            isMenu ? 'text-[#0A66D6]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <UtensilsCrossed className="w-5 h-5" strokeWidth={isMenu ? 2.4 : 1.8} />
          <span className="mt-0.5 leading-none">Menu</span>
        </Link>

        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          className="relative flex flex-col items-center justify-center h-full text-[11px] font-semibold text-slate-600 hover:text-[#0A66D6] transition cursor-pointer"
        >
          <div className="relative">
            <ShoppingCart className="w-5 h-5" strokeWidth={1.9} />
            {totalCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono tabular-nums font-bold flex items-center justify-center leading-none">
                {totalCount}
              </span>
            )}
          </div>
          <span className="mt-0.5 leading-none">Cart</span>
        </button>

        <Link
          to="/student/orders"
          className={`flex flex-col items-center justify-center h-full text-[11px] font-semibold transition ${
            isOrders ? 'text-[#0A66D6]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <ClipboardList className="w-5 h-5" strokeWidth={isOrders ? 2.4 : 1.8} />
          <span className="mt-0.5 leading-none">Orders</span>
        </Link>

        <Link
          to="/profile"
          className={`flex flex-col items-center justify-center h-full text-[11px] font-semibold transition ${
            isProfile ? 'text-[#0A66D6]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <User className="w-5 h-5" strokeWidth={isProfile ? 2.4 : 1.8} />
          <span className="mt-0.5 leading-none">Profile</span>
        </Link>
      </div>
    </nav>
  );
};
