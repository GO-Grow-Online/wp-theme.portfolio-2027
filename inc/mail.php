<?php
/**
 * WordPress Mailer (SMTP via phpmailer_init) & Contact Form AJAX Handler (wp_mail).
 *
 * Credentials can be overridden cleanly in wp-config.php (recommended before production)
 * using constants: JS_SMTP_HOST, JS_SMTP_PORT, JS_SMTP_SECURE, JS_SMTP_USER, JS_SMTP_PASS,
 * JS_SMTP_FROM, JS_SMTP_FROM_NAME, JS_SMTP_TO.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Resolve SMTP & recipient settings (wp-config.php constants > env vars > defaults).
 */
function js_mail_get_smtp_config() {
	$read = static function ( $name, $default = '' ) {
		if ( defined( $name ) ) {
			return constant( $name );
		}
		$env = getenv( $name );
		if ( $env !== false && $env !== '' ) {
			return $env;
		}
		return $default;
	};

	$user = (string) $read( 'JS_SMTP_USER', 'julien.growonline@gmail.com' );
	$pass = preg_replace( '/\s+/', '', (string) $read( 'JS_SMTP_PASS', 'dbiqnrvmmsqcrira' ) );

	return [
		'host'      => (string) $read( 'JS_SMTP_HOST', 'smtp.gmail.com' ),
		'port'      => (int) $read( 'JS_SMTP_PORT', 465 ),
		'secure'    => (string) $read( 'JS_SMTP_SECURE', 'ssl' ), // 'ssl' (465) or 'tls' (587)
		'user'      => $user,
		'pass'      => $pass,
		'from'      => (string) $read( 'JS_SMTP_FROM', $user ),
		'from_name' => (string) $read( 'JS_SMTP_FROM_NAME', get_bloginfo( 'name' ) ?: 'Julien Scheen' ),
		'to'        => (string) $read( 'JS_SMTP_TO', 'julien.growonline@gmail.com' ),
	];
}

/**
 * Configure WordPress's native PHPMailer instance to send via Gmail SMTP.
 */
function js_mail_configure_phpmailer( $phpmailer ) {
	$cfg = js_mail_get_smtp_config();
	if ( empty( $cfg['host'] ) || empty( $cfg['user'] ) ) {
		return;
	}

	$phpmailer->isSMTP();
	$phpmailer->Host       = $cfg['host'];
	$phpmailer->Port       = $cfg['port'];
	$phpmailer->SMTPSecure = $cfg['secure'];
	$phpmailer->SMTPAuth   = true;
	$phpmailer->Username   = $cfg['user'];
	$phpmailer->Password   = $cfg['pass'];
	$phpmailer->CharSet    = 'UTF-8';
	$phpmailer->Timeout    = 15;
}
add_action( 'phpmailer_init', 'js_mail_configure_phpmailer', 20 );

/**
 * Ensure WordPress always sends From the authenticated SMTP account (avoids Gmail SPF/DMARC issues).
 */
function js_mail_filter_from_address( $from_email ) {
	$cfg = js_mail_get_smtp_config();
	return ! empty( $cfg['from'] ) ? $cfg['from'] : $from_email;
}
add_filter( 'wp_mail_from', 'js_mail_filter_from_address', 20 );

function js_mail_filter_from_name( $from_name ) {
	$cfg = js_mail_get_smtp_config();
	return ! empty( $cfg['from_name'] ) ? $cfg['from_name'] : $from_name;
}
add_filter( 'wp_mail_from_name', 'js_mail_filter_from_name', 20 );

/**
 * AJAX handler for the portfolio contact form using WordPress wp_mail().
 */
function js_mail_handle_contact_form() {
	if ( strtoupper( $_SERVER['REQUEST_METHOD'] ?? '' ) !== 'POST' ) {
		wp_send_json( [
			'success' => false,
			'error'   => '<p>' . esc_html__( 'Méthode non autorisée.', 'julienscheen' ) . '</p>',
		] );
	}

	// CSRF verification.
	$nonce = isset( $_POST['contact_nonce'] ) ? sanitize_text_field( wp_unslash( $_POST['contact_nonce'] ) ) : '';
	if ( ! wp_verify_nonce( $nonce, 'js_contact_form' ) ) {
		wp_send_json( [
			'success' => false,
			'error'   => '<p>' . esc_html__( 'Votre session a expiré. Veuillez recharger la page et réessayer.', 'julienscheen' ) . '</p>',
		] );
	}

	// Honeypot check (hidden "send" field must stay empty).
	$honeypot = isset( $_POST['send'] ) ? trim( (string) wp_unslash( $_POST['send'] ) ) : '';
	if ( $honeypot !== '' ) {
		wp_send_json( [
			'success' => false,
			'error'   => '<p>' . esc_html__( "Le mail n'a pas été envoyé. Spam-bot détecté.", 'julienscheen' ) . '</p>',
		] );
	}

	// Sanitize fields.
	$name    = isset( $_POST['name'] ) ? sanitize_text_field( wp_unslash( $_POST['name'] ) ) : '';
	$email   = isset( $_POST['email'] ) ? sanitize_email( wp_unslash( $_POST['email'] ) ) : '';
	$phone   = isset( $_POST['phone'] ) ? sanitize_text_field( wp_unslash( $_POST['phone'] ) ) : '';
	$company = isset( $_POST['company'] ) ? sanitize_text_field( wp_unslash( $_POST['company'] ) ) : '';
	$subject = isset( $_POST['subject'] ) ? sanitize_text_field( wp_unslash( $_POST['subject'] ) ) : '';
	$message = isset( $_POST['message'] ) ? sanitize_textarea_field( wp_unslash( $_POST['message'] ) ) : '';
	$consent = ! empty( $_POST['consent'] );

	$errors = [];

	if ( $name === '' || $email === '' || $subject === '' ) {
		$errors[] = esc_html__( 'Veuillez compléter les champs obligatoires indiqués.', 'julienscheen' );
	}
	if ( $email !== '' && ! is_email( $email ) ) {
		$errors[] = esc_html__( 'Veuillez entrer une adresse e-mail valide.', 'julienscheen' );
	}
	if ( $phone !== '' && ! preg_match( '/^\+?(\d{1,4}[-.\s]?){1,14}(\(\d+\))?[-.\s]?\d+$/', $phone ) ) {
		$errors[] = esc_html__( 'Veuillez entrer un numéro de téléphone valide.', 'julienscheen' );
	}
	if ( ! $consent ) {
		$errors[] = esc_html__( 'Veuillez accepter le traitement de vos données pour envoyer le formulaire.', 'julienscheen' );
	}

	if ( ! empty( $errors ) ) {
		wp_send_json( [
			'success' => false,
			'error'   => '<p>' . implode( '</p><p>', $errors ) . '</p>',
		] );
	}

	$none_label   = '<i>' . esc_html__( 'Aucun(e)', 'julienscheen' ) . '</i>';
	$display_name = esc_html( $name );
	$display_mail = esc_html( $email );
	$display_tel  = $phone !== '' ? esc_html( $phone ) : $none_label;
	$display_comp = $company !== '' ? esc_html( $company ) : $none_label;
	$display_subj = esc_html( $subject );
	$display_msg  = $message !== '' ? nl2br( esc_html( $message ) ) : $none_label;
	$year         = gmdate( 'Y' );
	$site_name    = esc_html( get_bloginfo( 'name' ) ?: 'Julien Scheen' );

	$body = <<<HTML
<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Formulaire de contact</title>
</head>
<body style="margin:0;padding:32px 16px;background:#f4f5f9;font-family:Arial,Helvetica,sans-serif;color:#1B204C;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(27,32,76,0.08);">
        <div style="background:#1B204C;padding:28px 24px;text-align:center;">
            <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;">Nouveau message — {$site_name}</h1>
        </div>
        <div style="padding:28px 24px;">
            <h2 style="margin:0 0 20px;font-size:18px;color:#1B204C;">{$display_name} souhaite vous contacter</h2>
            <div style="padding:16px 20px;border-left:4px solid #FB8F2B;background:#f9f9fc;border-radius:8px;margin-bottom:20px;">
                <p style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#6c7293;font-weight:700;">Coordonnées</p>
                <p style="margin:4px 0;font-size:14px;"><strong>Nom :</strong> {$display_name}</p>
                <p style="margin:4px 0;font-size:14px;"><strong>Email :</strong> <a href="mailto:{$display_mail}" style="color:#1B204C;">{$display_mail}</a></p>
                <p style="margin:4px 0;font-size:14px;"><strong>Téléphone :</strong> {$display_tel}</p>
                <p style="margin:4px 0;font-size:14px;"><strong>Société :</strong> {$display_comp}</p>
            </div>
            <div style="padding:16px 20px;border:1px solid #e6e8f0;border-radius:8px;">
                <p style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#6c7293;font-weight:700;">Message</p>
                <p style="margin:0 0 10px;font-size:15px;font-weight:700;color:#1B204C;">{$display_subj}</p>
                <p style="margin:0;font-size:14px;line-height:1.65;color:#33395e;">{$display_msg}</p>
            </div>
        </div>
        <div style="padding:18px 24px;background:#f4f5f9;text-align:center;font-size:12px;color:#6c7293;">
            <p style="margin:0 0 4px;">&copy; {$year} {$site_name} — Grow Online</p>
            <p style="margin:0;"><a href="https://www.grow-online.be" target="_blank" style="color:#1B204C;">www.grow-online.be</a></p>
        </div>
    </div>
</body>
</html>
HTML;

	$cfg = js_mail_get_smtp_config();

	// Strip CRLF to prevent header injection in Reply-To.
	$reply_name = trim( str_replace( [ "\r", "\n", '"', '<', '>' ], '', $name ) );
	$headers    = [
		'Content-Type: text/html; charset=UTF-8',
		sprintf( 'Reply-To: %s <%s>', $reply_name, $email ),
	];

	$mail_error = null;
	$capture_error = static function ( $wp_error ) use ( &$mail_error ) {
		if ( is_wp_error( $wp_error ) ) {
			$mail_error = $wp_error->get_error_message();
		}
	};

	add_action( 'wp_mail_failed', $capture_error );
	$sent = wp_mail(
		$cfg['to'],
		sprintf( 'Formulaire de : %s — %s', $name, $subject ),
		$body,
		$headers
	);
	remove_action( 'wp_mail_failed', $capture_error );

	if ( $sent ) {
		wp_send_json( [ 'success' => true ] );
	}

	if ( $mail_error ) {
		error_log( '[Portfolio Contact Form] wp_mail failed: ' . $mail_error );
	}

	$user_msg = __( "Le mail n'a pas pu être envoyé. Veuillez réessayer ou me contacter directement par e-mail.", 'julienscheen' );
	if ( defined( 'WP_DEBUG' ) && WP_DEBUG && $mail_error ) {
		$user_msg .= ' (' . $mail_error . ')';
	}

	wp_send_json( [
		'success' => false,
		'error'   => '<p>' . esc_html( $user_msg ) . '</p>',
	] );
}
add_action( 'wp_ajax_send_contact_form', 'js_mail_handle_contact_form' );
add_action( 'wp_ajax_nopriv_send_contact_form', 'js_mail_handle_contact_form' );
