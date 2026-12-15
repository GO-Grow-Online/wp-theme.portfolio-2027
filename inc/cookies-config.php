<?php
/**
 * Google Tag Manager & Google Consent Mode v2 configuration.
 *
 * Loaded automatically by functions.php and consumed via js_get_cookies_config()
 * in StarterSite::add_to_context().
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! function_exists( 'js_get_cookies_config' ) ) {
	function js_get_cookies_config() {
		return [
			'gtm_id'        => 'GTM-M5G7VDFD',
			'ttl_days'      => 180, // 6 months (APD Belgium / GDPR recommendation)
			'cookies_cfg'   => [
				// Required since Google Consent Mode v2
				[
					'slug'    => 'ad_storage',
					'type'    => 'marketing',
					'default' => 'denied',
					'active'  => true,
				],
				[
					'slug'    => 'ad_user_data',
					'type'    => 'marketing',
					'default' => 'denied',
					'active'  => true,
				],
				[
					'slug'    => 'ad_personalization',
					'type'    => 'marketing',
					'default' => 'denied',
					'active'  => true,
				],
				[
					'slug'    => 'analytics_storage',
					'type'    => 'analytics',
					'default' => 'denied',
					'active'  => true,
				],
				[
					'slug'    => 'personalization_storage',
					'type'    => 'marketing',
					'default' => 'denied',
					'active'  => true,
				],
				// Strictly necessary (exempt from consent under ePrivacy / GDPR)
				[
					'slug'    => 'functionality_storage',
					'type'    => 'necessary',
					'default' => 'granted',
					'active'  => true,
				],
				[
					'slug'    => 'security_storage',
					'type'    => 'necessary',
					'default' => 'granted',
					'active'  => true,
				],
			],
			'cookies_types' => [
				[
					'slug'     => 'necessary',
					'title'    => __( 'Nécessaires', 'Cookie-banner' ),
					'infos'    => __( 'Indispensables au fonctionnement, à la sécurité du site et à la mémorisation de vos préférences de consentement. Toujours actifs.', 'Cookie-banner' ),
					'required' => true,
				],
				[
					'slug'     => 'analytics',
					'title'    => __( 'Analytics', 'Cookie-banner' ),
					'infos'    => __( "Permet de mesurer l'audience et d'améliorer les performances du site.", 'Cookie-banner' ),
					'required' => false,
				],
				[
					'slug'     => 'marketing',
					'title'    => __( 'Marketing & personnalisation', 'Cookie-banner' ),
					'infos'    => __( 'Permet de personnaliser le contenu et de mesurer la pertinence de nos campagnes.', 'Cookie-banner' ),
					'required' => false,
				],
			],
		];
	}
}
