package com.moneybin

import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * "Sign in with Google" through Android Credential Manager.
 *
 * signIn(webClientId, nonce?) shows the Google account picker and resolves with a Google ID token
 * (JWT) that the MoneyTrack backend verifies at POST /v1/auth/google. Rejection codes:
 * CANCELLED (user dismissed), NO_CREDENTIAL (no Google account / misconfigured client),
 * NO_ACTIVITY, FAILED.
 */
class GoogleSignInModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

  override fun getName(): String = NAME

  @ReactMethod
  fun signIn(webClientId: String, nonce: String?, promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "No foreground activity to show Google sign-in")
      return
    }
    if (webClientId.isBlank()) {
      promise.reject("FAILED", "Google sign-in is not configured")
      return
    }
    val option =
        GetSignInWithGoogleOption.Builder(webClientId)
            .apply { if (!nonce.isNullOrBlank()) setNonce(nonce) }
            .build()
    val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
    scope.launch {
      try {
        val result = CredentialManager.create(activity).getCredential(activity, request)
        val credential = result.credential
        if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
          val google = GoogleIdTokenCredential.createFrom(credential.data)
          promise.resolve(google.idToken)
        } else {
          promise.reject("FAILED", "Unexpected credential type: ${credential.type}")
        }
      } catch (e: GetCredentialCancellationException) {
        promise.reject("CANCELLED", "Google sign-in was cancelled", e)
      } catch (e: NoCredentialException) {
        promise.reject("NO_CREDENTIAL", "No Google account available on this device", e)
      } catch (e: GoogleIdTokenParsingException) {
        promise.reject("FAILED", "Could not read the Google credential", e)
      } catch (e: GetCredentialException) {
        promise.reject("FAILED", e.message ?: "Google sign-in failed", e)
      } catch (e: Exception) {
        promise.reject("FAILED", e.message ?: "Google sign-in failed", e)
      }
    }
  }

  @ReactMethod
  fun signOut(promise: Promise) {
    scope.launch {
      try {
        CredentialManager.create(ctx).clearCredentialState(ClearCredentialStateRequest())
        promise.resolve(null)
      } catch (e: ClearCredentialException) {
        promise.reject("FAILED", e.message ?: "Could not clear Google sign-in state", e)
      } catch (e: Exception) {
        promise.reject("FAILED", e.message ?: "Could not clear Google sign-in state", e)
      }
    }
  }

  override fun invalidate() {
    scope.cancel()
    super.invalidate()
  }

  companion object {
    const val NAME = "GoogleSignInModule"
  }
}
