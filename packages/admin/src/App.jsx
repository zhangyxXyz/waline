import React from 'react';
import { Provider } from 'react-redux';
import { Route, BrowserRouter as Router, Routes } from 'react-router';

import Access from './components/Access.jsx';
import Forgot from './pages/forgot/index.jsx';
import Login from './pages/login/index.jsx';
import Mail from './pages/mail/index.jsx';
import ManageComments from './pages/manage-comments/index.jsx';
import Migration from './pages/migration/index.jsx';
import Profile from './pages/profile/index.jsx';
import Register from './pages/register/index.jsx';
import User from './pages/user/index.jsx';
import Visits from './pages/visits/index.jsx';
import { store } from './store/index.js';

// Draw the dots once. Only the two wave layers move, without a JS animation loop.
const waves = (
  <svg
    className="waline-waves"
    aria-hidden="true"
    viewBox="0 0 1440 320"
    preserveAspectRatio="none"
  >
    <g>
      {Array.from({ length: 14 }, (_, row) => (
        <path
          key={row}
          d={`M-160 ${90 + row * 14} C280 ${-130 + row * 22} 630 ${470 - row * 8} 1060 ${150 + row * 5} S1480 ${25 + row * 16} 1620 ${140 + row * 11}`}
        />
      ))}
    </g>
    <g>
      {Array.from({ length: 10 }, (_, row) => (
        <path
          key={row}
          d={`M-160 ${190 + row * 10} Q200 ${390 - row * 7} 630 ${180 + row * 7} T1620 ${150 + row * 20}`}
        />
      ))}
    </g>
  </svg>
);

export default function App() {
  const basePath = location.pathname.match(/(.*?)\/ui/u)?.[1] ?? '/';

  return (
    <Provider store={store}>
      {waves}
      <Router basename={basePath}>
        <Routes>
          <Route
            path="/ui/visits"
            element={
              <Access meta={{ auth: 'administrator' }}>
                <Visits />
              </Access>
            }
          />
          <Route
            path="/ui/mail"
            element={
              <Access meta={{ auth: 'administrator' }}>
                <Mail />
              </Access>
            }
          />
          <Route
            path="/ui"
            exact
            element={
              <Access meta={{ auth: 'administrator' }}>
                <ManageComments />
              </Access>
            }
          />
          <Route
            path="/ui/user"
            exact
            element={
              <Access meta={{ auth: 'administrator' }}>
                <User />
              </Access>
            }
          />
          <Route
            path="/ui/migration"
            exact
            element={
              <Access meta={{ auth: 'administrator' }}>
                <Migration />
              </Access>
            }
          />
          <Route path="/ui/login" exact element={<Login />} />
          <Route path="/ui/register" exact element={<Register />} />
          <Route path="/ui/forgot" exact element={<Forgot />} />
          <Route
            path="/ui/profile"
            exact
            element={
              <Access>
                <Profile />
              </Access>
            }
          />
        </Routes>
      </Router>
    </Provider>
  );
}
