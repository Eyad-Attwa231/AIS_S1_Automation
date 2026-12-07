import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { GuestLayout } from './components/layout/GuestLayout'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { LoginPage } from './pages/LoginPage'
import { SignUpPage } from './pages/SignUpPage'
import { HomePage } from './pages/HomePage'
import { ServicesPage } from './pages/ServicesPage'
import { BookPage } from './pages/BookPage'
import { MyBookingsPage } from './pages/MyBookingsPage'
import { ConciergePage } from './pages/ConciergePage'
import { AuthDebugPage } from './pages/AuthDebugPage'
import { ComponentsDemo } from './pages/ComponentsDemo'
import ConnectionTest from './ConnectionTest'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<GuestLayout />}>
            {/* Public routes */}
            <Route path="/" element={<HomePage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignUpPage />} />
            <Route path="/connection-test" element={<ConnectionTest />} />
            <Route path="/components-demo" element={<ComponentsDemo />} />

            {/* Protected routes */}
            <Route
              path="/book"
              element={
                <ProtectedRoute>
                  <BookPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/my-bookings"
              element={
                <ProtectedRoute>
                  <MyBookingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/concierge"
              element={
                <ProtectedRoute>
                  <ConciergePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/auth-debug"
              element={
                <ProtectedRoute>
                  <AuthDebugPage />
                </ProtectedRoute>
              }
            />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
