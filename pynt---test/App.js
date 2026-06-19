import { StyleSheet, Text, View, TouchableOpacity, Animated, FlatList, Dimensions, TextInput, KeyboardAvoidingView, Platform, ActivityIndicator, Alert } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import { WebView } from 'react-native-webview';
import { createClient } from '@supabase/supabase-js';

const GOOGLE_API_KEY = 'AIzaSyAnjv6bOBpAK4ZWqH8kCFmxWFIyLP6BShw';
const SUPABASE_URL = 'https://okywdvckqgoiacruxeiq.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9reXdkdmNrcWdvaWFjcnV4ZWlxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2MjYwNzEsImV4cCI6MjA5NzIwMjA3MX0.GkkEnGsafyFhHn4CpIAm_JMPNeM16N8-c50RkSPufR4';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { width } = Dimensions.get('window');
const RADAR_SIZE = width - 48;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const φ1 = lat1 * Math.PI / 180, φ2 = lat2 * Math.PI / 180;
  const Δφ = (lat2 - lat1) * Math.PI / 180, Δλ = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(Δφ/2)**2 + Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function getBearing(lat1, lon1, lat2, lon2) {
  const φ1 = lat1 * Math.PI / 180, φ2 = lat2 * Math.PI / 180;
  const Δλ = (lon2 - lon1) * Math.PI / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1)*Math.sin(φ2) - Math.sin(φ1)*Math.cos(φ2)*Math.cos(Δλ);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function getRadarHTML(pubs, selectedPubId) {
  const pubsData = JSON.stringify(pubs.map(p => ({
    id: p.id, bearing: p.bearing, distance: p.distance,
  })));
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
* { margin:0; padding:0; box-sizing:border-box; }
body { background:#1a1a1a; overflow:hidden; width:100vw; height:100vh; display:flex; align-items:center; justify-content:center; }
canvas { display:block; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
const SZ = Math.min(window.innerWidth, window.innerHeight);
canvas.width = SZ; canvas.height = SZ;
const CX = SZ/2, CY = SZ/2, R = SZ*0.44;
const TWO_PI = Math.PI*2;
const SWEEP_SEC = 5, TRAIL_DEG = 70, MAX_DIST = 30;
const SELECTED_ID = '${selectedPubId}';
const PUBS = ${pubsData};
let heading = 0, sweepDeg = 0, lastTime = null;
const dots = {};
PUBS.forEach(function(p) {
  dots[p.id] = { bearing: p.bearing, distance: p.distance, brightness: 0, lastTrigger: -99999, isSelected: p.id === SELECTED_ID, x: CX, y: CY };
});
function draw(ts) {
  if (!lastTime) lastTime = ts;
  var dt = Math.min((ts - lastTime)/1000, 0.1); lastTime = ts;
  sweepDeg = (sweepDeg + (360/SWEEP_SEC)*dt) % 360;
  var sweepRad = sweepDeg*Math.PI/180 - Math.PI/2;
  var ids = Object.keys(dots), now = Date.now();
  for (var i = 0; i < ids.length; i++) {
    var d = dots[ids[i]];
    var relBearing = ((d.bearing - heading) + 360) % 360;
    if (d.brightness <= 0) {
      var a = relBearing*Math.PI/180 - Math.PI/2;
      var r = Math.min(d.distance, MAX_DIST)/MAX_DIST * R;
      d.x = CX + Math.cos(a)*r; d.y = CY + Math.sin(a)*r;
    }
    var diff = ((sweepDeg - relBearing) + 360) % 360;
    if (diff < 2.5 && now - d.lastTrigger > (SWEEP_SEC*1000 - 300)) {
      d.lastTrigger = now; d.brightness = 1.0;
    }
    if (d.brightness > 0) d.brightness = Math.max(0, d.brightness - dt*0.27);
  }
  ctx.fillStyle = '#1a1a1a'; ctx.fillRect(0,0,SZ,SZ);
  var rings = [{r:R,label:'30m'},{r:R*0.67,label:'20m'},{r:R*0.34,label:'10m'}];
  for (var i = 0; i < rings.length; i++) {
    ctx.beginPath(); ctx.arc(CX,CY,rings[i].r,0,TWO_PI);
    ctx.strokeStyle='rgba(244,166,39,0.22)'; ctx.lineWidth=1; ctx.stroke();
    ctx.fillStyle='rgba(244,166,39,0.35)'; ctx.font='11px monospace';
    ctx.fillText(rings[i].label, CX+rings[i].r+4, CY-4);
  }
  ctx.strokeStyle='rgba(244,166,39,0.1)'; ctx.lineWidth=1;
  ctx.beginPath(); ctx.moveTo(CX-R,CY); ctx.lineTo(CX+R,CY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(CX,CY-R); ctx.lineTo(CX,CY+R); ctx.stroke();
  var TRAIL_RAD = TRAIL_DEG*Math.PI/180, STEPS = 48;
  for (var i = 0; i < STEPS; i++) {
    var a1 = sweepRad-((i+1)/STEPS)*TRAIL_RAD, a2 = sweepRad-(i/STEPS)*TRAIL_RAD;
    var opacity = ((STEPS-i)/STEPS)*0.38;
    ctx.beginPath(); ctx.moveTo(CX,CY); ctx.arc(CX,CY,R,a1,a2); ctx.closePath();
    ctx.fillStyle='rgba(244,166,39,'+opacity.toFixed(3)+')'; ctx.fill();
  }
  ctx.beginPath(); ctx.moveTo(CX,CY);
  ctx.lineTo(CX+Math.cos(sweepRad)*R, CY+Math.sin(sweepRad)*R);
  ctx.strokeStyle='rgba(244,166,39,1)'; ctx.lineWidth=2; ctx.stroke();
  for (var i = 0; i < ids.length; i++) {
    var d = dots[ids[i]];
    if (d.brightness <= 0.02) continue;
    var dotR = d.isSelected ? 7 : 4.5;
    var glow = ctx.createRadialGradient(d.x,d.y,0,d.x,d.y,dotR*5);
    glow.addColorStop(0,'rgba(244,166,39,'+(d.brightness*0.65).toFixed(2)+')');
    glow.addColorStop(1,'rgba(244,166,39,0)');
    ctx.beginPath(); ctx.arc(d.x,d.y,dotR*5,0,TWO_PI); ctx.fillStyle=glow; ctx.fill();
    ctx.beginPath(); ctx.arc(d.x,d.y,dotR,0,TWO_PI);
    ctx.fillStyle='rgba(244,166,39,'+d.brightness.toFixed(2)+')'; ctx.fill();
  }
  var sel = PUBS.find(function(p){return p.id===SELECTED_ID;});
  if (sel) {
    var relDeg = ((sel.bearing-heading)+360)%360;
    var relRad = relDeg*Math.PI/180;
    ctx.save(); ctx.translate(CX,CY); ctx.rotate(relRad);
    ctx.beginPath(); ctx.moveTo(0,-26); ctx.lineTo(-9,-8); ctx.lineTo(9,-8); ctx.closePath();
    ctx.fillStyle='rgba(244,166,39,1)'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(0,-8); ctx.lineTo(0,22);
    ctx.strokeStyle='rgba(244,166,39,1)'; ctx.lineWidth=3; ctx.lineCap='round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-7,12); ctx.lineTo(0,22); ctx.lineTo(7,12);
    ctx.strokeStyle='rgba(244,166,39,0.6)'; ctx.lineWidth=2; ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(CX,CY,4,0,TWO_PI); ctx.fillStyle='rgba(244,166,39,1)'; ctx.fill();
  requestAnimationFrame(draw);
}
window.updateHeading = function(h) { heading = h; };
requestAnimationFrame(draw);
</script>
</body>
</html>`;
}

export default function App() {
  const fillAnim = useRef(new Animated.Value(0)).current;
  const webViewRef = useRef(null);

  const [activeTab, setActiveTab] = useState('find');
  const [findStage, setFindStage] = useState('splash');
  const [overlay, setOverlay] = useState(null);
  const [preAuthOverlay, setPreAuthOverlay] = useState(null);

  const [ready, setReady] = useState(false);
  const [pubs, setPubs] = useState([]);
  const [selectedPub, setSelectedPub] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [bearing, setBearing] = useState(0);
  const [heading, setHeading] = useState(0);

  const [user, setUser] = useState(null);
  const [username, setUsername] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [checkInMessage, setCheckInMessage] = useState(null);

  const [myPubs, setMyPubs] = useState([]);
  const [myPubsLoading, setMyPubsLoading] = useState(false);
  const [deletingKey, setDeletingKey] = useState(null);

  useEffect(() => {
    setTimeout(() => {
      Animated.timing(fillAnim, { toValue: 1, duration: 2500, useNativeDriver: false })
        .start(() => setReady(true));
    }, 500);
  }, []);

  useEffect(() => {
    if (overlay === 'compass' && webViewRef.current) {
      webViewRef.current.injectJavaScript(
        `if(window.updateHeading) window.updateHeading(${heading}); true;`
      );
    }
  }, [heading, overlay]);

  useEffect(() => {
    let sub;
    if (overlay === 'compass') {
      Location.watchHeadingAsync(h => {
        setHeading(h.trueHeading >= 0 ? h.trueHeading : h.magHeading);
      }).then(s => { sub = s; });
    }
    return () => { if (sub) sub.remove(); };
  }, [overlay]);

  useEffect(() => {
    if (activeTab === 'mypubs' && user) {
      fetchMyPubs();
    }
  }, [activeTab, user]);

  const fetchMyPubs = async () => {
    setMyPubsLoading(true);
    const { data, error } = await supabase
      .from('check_ins')
      .select('google_place_id, pub_name, pub_address, checked_in_at')
      .eq('user_id', user.id)
      .order('checked_in_at', { ascending: false });

    if (!error && data) {
      const grouped = {};
      data.forEach(row => {
        const key = row.google_place_id || row.pub_name;
        if (!grouped[key]) {
          grouped[key] = {
            key, name: row.pub_name, address: row.pub_address,
            visits: 0, lastVisit: row.checked_in_at,
          };
        }
        grouped[key].visits += 1;
      });
      setMyPubs(Object.values(grouped));
    }
    setMyPubsLoading(false);
  };

  const deletePub = (pub) => {
    Alert.alert(
      'Remove check-ins?',
      `This will delete all check-ins for ${pub.name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            setDeletingKey(pub.key);
            const { error } = await supabase
              .from('check_ins')
              .delete()
              .eq('user_id', user.id)
              .eq('google_place_id', pub.key);
            setDeletingKey(null);
            if (!error) fetchMyPubs();
          },
        },
      ]
    );
  };

  const fillHeight = fillAnim.interpolate({ inputRange: [0,1], outputRange: ['0%','85%'] });
  const foamOpacity = fillAnim.interpolate({ inputRange: [0.7,1], outputRange: [0,1] });

  const findPubs = async () => {
    setLoading(true); setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { setError('Location permission denied.'); setLoading(false); return; }
      const loc = await Location.getCurrentPositionAsync({});
      const { latitude, longitude } = loc.coords;
      const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': GOOGLE_API_KEY,
          'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.id,places.location,places.rating,places.currentOpeningHours',
        },
        body: JSON.stringify({
          includedTypes: ['bar'], maxResultCount: 20,
          locationRestriction: { circle: { center: { latitude, longitude }, radius: 1000 } },
        }),
      });
      const data = await res.json();
      if (data.places?.length > 0) {
        const sorted = data.places
          .map(p => ({
            ...p,
            distance: Math.round(getDistance(latitude, longitude, p.location.latitude, p.location.longitude)),
            bearing: getBearing(latitude, longitude, p.location.latitude, p.location.longitude),
          }))
          .sort((a, b) => a.distance - b.distance);
        setPubs(sorted);
        setFindStage('results');
      } else { setError('No pubs found nearby.'); }
    } catch (e) { setError('Error: ' + e.message); }
    setLoading(false);
  };

  const openPub = (pub) => {
    setSelectedPub(pub);
    setBearing(pub.bearing);
    setCheckInMessage(null);
    setOverlay('detail');
  };

  const resetAuthForm = () => {
    setEmail(''); setPassword(''); setUsernameInput(''); setAuthError(null);
  };

  const goToAuth = () => {
    setPreAuthOverlay(overlay);
    resetAuthForm();
    setOverlay('auth');
  };

  const handleAuth = async () => {
    setAuthError(null);
    if (isSignUp && !USERNAME_REGEX.test(usernameInput)) {
      setAuthError('Username must be 3-20 characters, letters/numbers/underscores only.');
      return;
    }
    setAuthLoading(true);
    try {
      if (isSignUp) {
        const { data: existing } = await supabase
          .from('profiles').select('username').eq('username', usernameInput).maybeSingle();
        if (existing) { setAuthError('That username is already taken.'); setAuthLoading(false); return; }

        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) { setAuthError(error.message); setAuthLoading(false); return; }

        if (data.user) {
          const { error: profileError } = await supabase
            .from('profiles').insert({ id: data.user.id, username: usernameInput });
          if (profileError) {
            setAuthError('Account created but profile setup failed: ' + profileError.message);
            setAuthLoading(false); return;
          }
          setUser(data.user);
          setUsername(usernameInput);
          resetAuthForm();
          setOverlay(preAuthOverlay);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) { setAuthError(error.message); setAuthLoading(false); return; }
        if (data.user) {
          const { data: profile } = await supabase
            .from('profiles').select('username').eq('id', data.user.id).maybeSingle();
          setUser(data.user);
          setUsername(profile?.username || null);
          resetAuthForm();
          setOverlay(preAuthOverlay);
        }
      }
    } catch (e) { setAuthError(e.message); }
    setAuthLoading(false);
  };

  const checkIn = async () => {
    if (!user) { goToAuth(); return; }
    setCheckInMessage(null);
    const { error } = await supabase.from('check_ins').insert({
      user_id: user.id,
      pub_id: null,
      google_place_id: selectedPub.id,
      pub_name: selectedPub.displayName?.text,
      pub_address: selectedPub.formattedAddress,
    });
    if (error) {
      setCheckInMessage(error.code === '23505' ? "Already checked in today!" : `Error: ${error.message}`);
    } else {
      setCheckInMessage('Checked in! 🍺');
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setUsername(null);
    setMyPubs([]);
    setActiveTab('find');
  };

  const TabBar = () => (
    <View style={styles.tabBar}>
      <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('find')}>
        <Text style={[styles.tabIcon, activeTab === 'find' && styles.tabActive]}>🧭</Text>
        <Text style={[styles.tabLabel, activeTab === 'find' && styles.tabActive]}>Find</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('mypubs')}>
        <Text style={[styles.tabIcon, activeTab === 'mypubs' && styles.tabActive]}>📍</Text>
        <Text style={[styles.tabLabel, activeTab === 'mypubs' && styles.tabActive]}>My Pubs</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('profile')}>
        <Text style={[styles.tabIcon, activeTab === 'profile' && styles.tabActive]}>👤</Text>
        <Text style={[styles.tabLabel, activeTab === 'profile' && styles.tabActive]}>Profile</Text>
      </TouchableOpacity>
    </View>
  );

  if (overlay === 'auth') {
    return (
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Text style={styles.logo}>PYNT</Text>
        <Text style={styles.authTitle}>{isSignUp ? 'Create account' : 'Sign in'}</Text>
        {isSignUp && (
          <TextInput style={styles.input} placeholder="Username" placeholderTextColor="#555"
            autoCapitalize="none" value={usernameInput} onChangeText={setUsernameInput} />
        )}
        <TextInput style={styles.input} placeholder="Email" placeholderTextColor="#555"
          keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />
        <TextInput style={styles.input} placeholder="Password" placeholderTextColor="#555"
          secureTextEntry value={password} onChangeText={setPassword} />
        {authError && <Text style={styles.authError}>{authError}</Text>}
        <TouchableOpacity
          style={[styles.button, (!email || !password || (isSignUp && !usernameInput)) && { opacity: 0.5 }]}
          onPress={handleAuth}
          disabled={authLoading || !email || !password || (isSignUp && !usernameInput)}>
          <Text style={styles.buttonText}>{authLoading ? 'Please wait...' : isSignUp ? 'Create Account' : 'Sign In'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { setIsSignUp(!isSignUp); setAuthError(null); }}>
          <Text style={styles.linkText}>{isSignUp ? 'Already have an account? Sign in' : "Don't have an account? Sign up"}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setOverlay(preAuthOverlay)} style={{ marginTop: 12 }}>
          <Text style={[styles.linkText, { color: '#555' }]}>Cancel</Text>
        </TouchableOpacity>
      </KeyboardAvoidingView>
    );
  }

  if (overlay === 'compass') {
    return (
      <View style={styles.container}>
        <Text style={styles.logo}>PYNT</Text>
        <Text style={styles.pubNameLarge}>{selectedPub?.displayName?.text}</Text>
        <Text style={styles.pubDistanceSmall}>{selectedPub?.distance}m away</Text>
        <WebView
          ref={webViewRef}
          source={{ html: getRadarHTML(pubs, selectedPub?.id) }}
          style={{ width: RADAR_SIZE, height: RADAR_SIZE, backgroundColor: '#1a1a1a' }}
          scrollEnabled={false} bounces={false} javaScriptEnabled={true} originWhitelist={['*']}
        />
        <Text style={styles.bearingText}>{Math.round(bearing)}° · {selectedPub?.distance}m</Text>
        <TouchableOpacity style={styles.button} onPress={() => setOverlay('detail')}>
          <Text style={styles.buttonText}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (overlay === 'detail') {
    const isOpen = selectedPub?.currentOpeningHours?.openNow;
    return (
      <View style={styles.container}>
        <Text style={styles.logo}>PYNT</Text>
        <View style={styles.detailCard}>
          <Text style={styles.detailName}>{selectedPub?.displayName?.text}</Text>
          <Text style={styles.detailAddress}>{selectedPub?.formattedAddress?.replace(', UK', '')}</Text>
          <View style={styles.detailRow}>
            <View style={styles.detailStat}>
              <Text style={styles.detailStatValue}>{selectedPub?.distance}m</Text>
              <Text style={styles.detailStatLabel}>distance</Text>
            </View>
            <View style={styles.detailStat}>
              <Text style={styles.detailStatValue}>{selectedPub?.rating ? `${selectedPub.rating} ★` : '—'}</Text>
              <Text style={styles.detailStatLabel}>rating</Text>
            </View>
            <View style={styles.detailStat}>
              <Text style={[styles.detailStatValue, { color: isOpen === true ? '#4CAF50' : isOpen === false ? '#ff4444' : '#888' }]}>
                {isOpen === true ? 'Open' : isOpen === false ? 'Closed' : '—'}
              </Text>
              <Text style={styles.detailStatLabel}>status</Text>
            </View>
          </View>
        </View>
        <TouchableOpacity style={styles.checkInButton} onPress={checkIn}>
          <Text style={styles.checkInText}>🍺 {user ? "I'm here" : 'Check In'}</Text>
        </TouchableOpacity>
        {checkInMessage && <Text style={styles.checkInMessage}>{checkInMessage}</Text>}
        <TouchableOpacity style={[styles.compassButton, { marginTop: 12 }]} onPress={() => setOverlay('compass')}>
          <Text style={styles.compassButtonText}>⊕ Navigate</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.button, { marginTop: 12 }]} onPress={() => setOverlay(null)}>
          <Text style={styles.buttonText}>← Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (activeTab === 'mypubs') {
    if (!user) {
      return (
        <View style={styles.container}>
          <Text style={styles.logo}>PYNT</Text>
          <Text style={styles.tagline}>my pubs</Text>
          <Text style={styles.emptyText}>Sign in to track your check-ins.</Text>
          <TouchableOpacity style={styles.button} onPress={goToAuth}>
            <Text style={styles.buttonText}>Sign In</Text>
          </TouchableOpacity>
          <TabBar />
        </View>
      );
    }
    return (
      <View style={[styles.container, { justifyContent: 'flex-start' }]}>
        <Text style={styles.logo}>PYNT</Text>
        <Text style={styles.tagline}>my pubs</Text>
        {myPubsLoading ? (
          <ActivityIndicator color="#F4A627" style={{ marginTop: 40 }} />
        ) : myPubs.length === 0 ? (
          <Text style={styles.emptyText}>No check-ins yet — go find a pub!</Text>
        ) : (
          <FlatList
            data={myPubs}
            keyExtractor={item => item.key}
            style={{ width: '100%' }}
            contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 100 }}
            renderItem={({ item }) => (
              <View style={styles.pubRow}>
                <View style={styles.pubInfo}>
                  <Text style={styles.pubName}>{item.name}</Text>
                  <Text style={styles.pubAddress}>{item.address?.replace(', UK', '')}</Text>
                  <Text style={styles.lastVisit}>Last visit: {formatDate(item.lastVisit)}</Text>
                </View>
                <View style={styles.visitBadge}>
                  <Text style={styles.visitBadgeText}>{item.visits}×</Text>
                </View>
                <TouchableOpacity
                  style={styles.deleteBtn}
                  onPress={() => deletePub(item)}
                  disabled={deletingKey === item.key}
                >
                  <Text style={styles.deleteBtnText}>
                    {deletingKey === item.key ? '…' : '✕'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          />
        )}
        <TabBar />
      </View>
    );
  }

  if (activeTab === 'profile') {
    if (!user) {
      return (
        <View style={styles.container}>
          <Text style={styles.logo}>PYNT</Text>
          <Text style={styles.tagline}>profile</Text>
          <Text style={styles.emptyText}>Sign in to see your profile.</Text>
          <TouchableOpacity style={styles.button} onPress={goToAuth}>
            <Text style={styles.buttonText}>Sign In</Text>
          </TouchableOpacity>
          <TabBar />
        </View>
      );
    }
    const totalVisits = myPubs.reduce((sum, p) => sum + p.visits, 0);
    return (
      <View style={styles.container}>
        <Text style={styles.logo}>PYNT</Text>
        <Text style={styles.usernameDisplay}>@{username}</Text>
        <View style={styles.detailCard}>
          <View style={styles.detailRow}>
            <View style={styles.detailStat}>
              <Text style={styles.detailStatValue}>{myPubs.length}</Text>
              <Text style={styles.detailStatLabel}>pubs visited</Text>
            </View>
            <View style={styles.detailStat}>
              <Text style={styles.detailStatValue}>{totalVisits}</Text>
              <Text style={styles.detailStatLabel}>total check-ins</Text>
            </View>
            <View style={styles.detailStat}>
              <Text style={styles.detailStatValue}>—</Text>
              <Text style={styles.detailStatLabel}>badges</Text>
            </View>
          </View>
        </View>
        <TouchableOpacity style={styles.button} onPress={signOut}>
          <Text style={styles.buttonText}>Sign Out</Text>
        </TouchableOpacity>
        <TabBar />
      </View>
    );
  }

  if (activeTab === 'find' && findStage === 'results') {
    return (
      <View style={[styles.container, { justifyContent: 'flex-start' }]}>
        <Text style={styles.logo}>PYNT</Text>
        <Text style={styles.tagline}>pubs near you</Text>
        <FlatList
          data={pubs} keyExtractor={item => item.id}
          style={{ width: '100%' }} contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 100 }}
          renderItem={({ item, index }) => (
            <TouchableOpacity style={styles.pubRow} onPress={() => openPub(item)}>
              <Text style={styles.pubNumber}>{index + 1}</Text>
              <View style={styles.pubInfo}>
                <Text style={styles.pubName}>{item.displayName?.text}</Text>
                <Text style={styles.pubAddress}>{item.formattedAddress?.replace(', UK', '')}</Text>
              </View>
              <Text style={styles.pubDistance}>{item.distance}m</Text>
            </TouchableOpacity>
          )}
        />
        <TabBar />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.logo}>PYNT</Text>
      <Text style={styles.tagline}>pub you're nearest to</Text>
      <View style={styles.glassOuter}>
        <View style={styles.glassInner}>
          <Animated.View style={[styles.beer, { height: fillHeight }]} />
          <Animated.View style={[styles.foam, { opacity: foamOpacity }]} />
        </View>
        <View style={styles.handle} />
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      {ready && (
        <TouchableOpacity style={styles.button} onPress={findPubs} disabled={loading}>
          <Text style={styles.buttonText}>{loading ? 'Finding...' : 'Find My Pub'}</Text>
        </TouchableOpacity>
      )}
      <TabBar />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1a1a1a', alignItems: 'center', justifyContent: 'center', paddingTop: 60 },
  logo: { fontSize: 48, fontWeight: 'bold', color: '#F4A627', letterSpacing: 8, marginBottom: 8 },
  tagline: { fontSize: 14, color: '#888', marginBottom: 32, letterSpacing: 2 },
  glassOuter: { flexDirection: 'row', alignItems: 'center', marginBottom: 48 },
  glassInner: { width: 90, height: 180, borderWidth: 3, borderColor: '#ffffff55', borderRadius: 4, borderTopLeftRadius: 8, borderTopRightRadius: 8, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: '#ffffff11' },
  beer: { width: '100%', backgroundColor: '#F4A627', position: 'absolute', bottom: 0 },
  foam: { position: 'absolute', top: 0, width: '100%', height: 24, backgroundColor: '#fff', borderRadius: 4, zIndex: 2 },
  handle: { width: 20, height: 60, borderWidth: 3, borderColor: '#ffffff55', borderRadius: 10, marginLeft: -3 },
  button: { backgroundColor: '#F4A627', paddingHorizontal: 40, paddingVertical: 16, borderRadius: 30, marginTop: 16, marginBottom: 8 },
  buttonText: { color: '#1a1a1a', fontWeight: 'bold', fontSize: 18 },
  pubRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#333' },
  pubNumber: { color: '#F4A627', fontWeight: 'bold', fontSize: 18, width: 30 },
  pubInfo: { flex: 1 },
  pubName: { color: '#fff', fontSize: 16, fontWeight: '600' },
  pubAddress: { color: '#888', fontSize: 13, marginTop: 2 },
  pubDistance: { color: '#F4A627', fontSize: 14, fontWeight: '600', marginLeft: 8 },
  lastVisit: { color: '#666', fontSize: 12, marginTop: 4 },
  visitBadge: { backgroundColor: '#F4A62722', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, marginRight: 8 },
  visitBadgeText: { color: '#F4A627', fontWeight: 'bold', fontSize: 14 },
  deleteBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#ff444422', alignItems: 'center', justifyContent: 'center' },
  deleteBtnText: { color: '#ff4444', fontSize: 14, fontWeight: 'bold' },
  error: { color: '#ff4444', marginBottom: 16 },
  emptyText: { color: '#888', fontSize: 14, marginBottom: 24, textAlign: 'center', paddingHorizontal: 40 },
  detailCard: { backgroundColor: '#2a2a2a', borderRadius: 16, padding: 24, width: '85%', marginBottom: 20 },
  detailName: { color: '#fff', fontSize: 22, fontWeight: 'bold', marginBottom: 8 },
  detailAddress: { color: '#888', fontSize: 14, marginBottom: 20 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between' },
  detailStat: { alignItems: 'center' },
  detailStatValue: { color: '#F4A627', fontSize: 20, fontWeight: 'bold' },
  detailStatLabel: { color: '#666', fontSize: 12, marginTop: 4 },
  checkInButton: { backgroundColor: '#F4A627', paddingHorizontal: 40, paddingVertical: 16, borderRadius: 30 },
  checkInText: { color: '#1a1a1a', fontWeight: 'bold', fontSize: 18 },
  checkInMessage: { color: '#F4A627', fontSize: 14, marginTop: 10 },
  compassButton: { backgroundColor: 'transparent', borderWidth: 2, borderColor: '#F4A627', paddingHorizontal: 40, paddingVertical: 16, borderRadius: 30 },
  compassButtonText: { color: '#F4A627', fontWeight: 'bold', fontSize: 18 },
  pubNameLarge: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 4, textAlign: 'center', paddingHorizontal: 24 },
  pubDistanceSmall: { color: '#888', fontSize: 14, marginBottom: 12 },
  bearingText: { color: 'rgba(244,166,39,0.6)', fontSize: 13, letterSpacing: 2, marginTop: 8 },
  authTitle: { color: '#fff', fontSize: 26, fontWeight: 'bold', marginBottom: 32 },
  input: { width: '80%', backgroundColor: '#2a2a2a', color: '#fff', borderRadius: 12, paddingHorizontal: 20, paddingVertical: 16, fontSize: 16, marginBottom: 12 },
  authError: { color: '#ff4444', marginBottom: 12, fontSize: 13, textAlign: 'center', paddingHorizontal: 24 },
  linkText: { color: '#F4A627', fontSize: 14, marginTop: 8 },
  usernameDisplay: { color: '#fff', fontSize: 18, fontWeight: '600', marginBottom: 24 },
  tabBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    flexDirection: 'row', backgroundColor: '#222',
    borderTopWidth: 1, borderTopColor: '#333',
    paddingBottom: 28, paddingTop: 12,
  },
  tabItem: { flex: 1, alignItems: 'center' },
  tabIcon: { fontSize: 20, opacity: 0.4, marginBottom: 2 },
  tabLabel: { fontSize: 11, color: '#666' },
  tabActive: { opacity: 1, color: '#F4A627' },
});