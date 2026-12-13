import React from 'react';
import { Provider } from 'react-redux';
import { Route, BrowserRouter as Router, Routes } from 'react-router';

import Access from './components/Access.jsx';
import WaveBackground from './components/WaveBackground.jsx';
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

export default function App() {
  const basePath = location.pathname.match(/(.*?)\/ui/u)?.[1] ?? '/';

  return (
    <Provider store={store}>
      <WaveBackground />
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
