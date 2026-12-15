<?php
/**
 * Deprecated standalone mailer endpoint.
 * Contact form submissions are now handled securely via WordPress admin-ajax.php (wp_mail + phpmailer_init)
 * in inc/mail.php.
 */

http_response_code( 410 );
header( 'Content-Type: application/json; charset=utf-8' );
echo json_encode( [
	'success' => false,
	'error'   => '<p>Ce point d’envoi a été remplacé. Veuillez recharger la page et réessayer.</p>',
] );
exit;
