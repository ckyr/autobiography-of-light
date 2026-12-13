// Sign-in and cloud copy for the Planner tab (Firebase, the same service your stringing app uses).
// Leave this as it is to keep locations on this device only. To keep them in your Google account, replace the
// line below with the web app settings from the Firebase console (Project settings > Your apps), for example:
//
// window.PLANNER_FIREBASE = { apiKey: "...", authDomain: "...firebaseapp.com", projectId: "...", appId: "..." };
//
// These settings are not secret. What keeps your data private is the Firestore rule described in the README.
window.PLANNER_FIREBASE = null;
