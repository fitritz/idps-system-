import React, { useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Avatar,
  Grid,
  Divider,
  Alert,
  Chip,
  List,
  ListItem,
  ListItemText,
  ListItemIcon,
} from '@mui/material';
import PersonIcon from '@mui/icons-material/Person';
import SaveIcon from '@mui/icons-material/Save';
import LockIcon from '@mui/icons-material/Lock';
import HistoryIcon from '@mui/icons-material/History';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';

const Profile = () => {
  const [profile, setProfile] = useState({
    email: 'admin@example.com',
    name: 'System Administrator',
    role: 'Admin',
    joinedDate: '2026-09-01',
  });

  const [passwords, setPasswords] = useState({
    current: '',
    new: '',
    confirm: '',
  });

  const [saved, setSaved] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  const activityLog = [
    { action: 'Logged in', timestamp: '2026-10-14 10:30:00', ip: '192.168.1.100' },
    { action: 'Blocked IP: 203.0.113.45', timestamp: '2026-10-14 09:15:23', ip: '192.168.1.100' },
    { action: 'Resolved alert #1234', timestamp: '2026-10-14 08:42:11', ip: '192.168.1.100' },
    { action: 'Changed settings', timestamp: '2026-10-13 16:20:05', ip: '192.168.1.100' },
    { action: 'Logged in', timestamp: '2026-10-13 08:00:00', ip: '192.168.1.100' },
  ];

  const handleProfileSave = () => {
    console.log('Saving profile:', profile);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handlePasswordChange = () => {
    if (passwords.new !== passwords.confirm) {
      alert('New passwords do not match!');
      return;
    }
    if (passwords.new.length < 8) {
      alert('Password must be at least 8 characters!');
      return;
    }
    console.log('Changing password');
    setPasswordChanged(true);
    setPasswords({ current: '', new: '', confirm: '' });
    setTimeout(() => setPasswordChanged(false), 3000);
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" gutterBottom>
        <PersonIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
        User Profile
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Manage your account settings and security
      </Typography>

      {saved && (
        <Alert severity="success" sx={{ mb: 3 }}>
          Profile updated successfully!
        </Alert>
      )}

      {passwordChanged && (
        <Alert severity="success" sx={{ mb: 3 }}>
          Password changed successfully!
        </Alert>
      )}

      <Grid container spacing={3}>
        {/* Profile Info */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
                <Avatar
                  sx={{
                    width: 80,
                    height: 80,
                    mr: 2,
                    bgcolor: 'primary.main',
                    fontSize: '2rem',
                  }}
                >
                  {profile.name.charAt(0)}
                </Avatar>
                <Box>
                  <Typography variant="h6">{profile.name}</Typography>
                  <Chip label={profile.role} color="primary" size="small" />
                  <Typography variant="caption" display="block" color="text.secondary" sx={{ mt: 1 }}>
                    Member since {profile.joinedDate}
                  </Typography>
                </Box>
              </Box>

              <Divider sx={{ mb: 2 }} />

              <TextField
                fullWidth
                label="Full Name"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                sx={{ mb: 2 }}
              />

              <TextField
                fullWidth
                label="Email"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                sx={{ mb: 2 }}
              />

              <TextField
                fullWidth
                label="Role"
                value={profile.role}
                disabled
                helperText="Contact system administrator to change role"
                sx={{ mb: 3 }}
              />

              <Button
                variant="contained"
                startIcon={<SaveIcon />}
                onClick={handleProfileSave}
                fullWidth
              >
                Save Profile
              </Button>
            </CardContent>
          </Card>
        </Grid>

        {/* Change Password */}
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <LockIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                Change Password
              </Typography>
              <Divider sx={{ mb: 2 }} />

              <TextField
                fullWidth
                type="password"
                label="Current Password"
                value={passwords.current}
                onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                sx={{ mb: 2 }}
              />

              <TextField
                fullWidth
                type="password"
                label="New Password"
                value={passwords.new}
                onChange={(e) => setPasswords({ ...passwords, new: e.target.value })}
                helperText="Must be at least 8 characters"
                sx={{ mb: 2 }}
              />

              <TextField
                fullWidth
                type="password"
                label="Confirm New Password"
                value={passwords.confirm}
                onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                sx={{ mb: 3 }}
              />

              <Button
                variant="contained"
                color="secondary"
                startIcon={<LockIcon />}
                onClick={handlePasswordChange}
                fullWidth
                disabled={!passwords.current || !passwords.new || !passwords.confirm}
              >
                Change Password
              </Button>
            </CardContent>
          </Card>
        </Grid>

        {/* Activity Log */}
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                <HistoryIcon sx={{ mr: 1, verticalAlign: 'middle' }} />
                Recent Activity
              </Typography>
              <Divider sx={{ mb: 2 }} />

              <List>
                {activityLog.map((activity, index) => (
                  <ListItem key={index}>
                    <ListItemIcon>
                      <CheckCircleIcon color="success" />
                    </ListItemIcon>
                    <ListItemText
                      primary={activity.action}
                      secondary={`${activity.timestamp} • IP: ${activity.ip}`}
                    />
                  </ListItem>
                ))}
              </List>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default Profile;
