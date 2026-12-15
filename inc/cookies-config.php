<?php 

$context['cookies_cfg'] = array(
	// Required since consent mode v2
	array('slug' => 'ad_storage', 'function' => "consentGrantedAdStorage", "type" => "marketing", 'active' => true ),
	array('slug' => 'ad_user_data', 'function' => "consentGrantedAdUserData", "type" => "marketing", 'active' => true ),
	array('slug' => 'ad_personalization', 'function' => "consentGrantedAdPersonnalisation", "type" => "marketing", 'active' => true ),
	array('slug' => 'analytics_storage', 'function' => "consentGrantedAnaliticsStorage", "type" => "analytics", 'active' => true ),

	// Additionnal
	array('slug' => 'functionality_storage', 'function' => "consentGrantedFunctionalityStorage", "type" => "necessary", 'active' => true ),
	array('slug' => 'personalization_storage', 'function' => "consentGrantedPersonnalisationStorage", "type" => "necessary", 'active' => true ),
	array('slug' => 'security_storage', 'function' => "consentGrantedSecurityStorage", "type" => "necessary", 'active' => true ),
);

// Cookie consent types
$context['cookies_types'] = array(
	array(
		'slug' => 'necessary', 
		'title' => __("Nécessaire", "Cookie-banner"), 
		'infos' => __("Comprend les cookies relatifs au fonctionnement et à la sécurité du site internet. Si ces cookies ne sont pas acceptés, ce pop-up ne se fermera jamais définitivement étant donné que vous n'aurez pas consenti à ce que nous enregistrons votre choix concernant les cookies relatifs au fonctionnement du site.", 'Cookie-banner'),
	),
	array(
		'slug' => 'analytics', 
		'title' => __("Analitics", "Cookie-banner"), 
		'infos' => __("Permet d'enregistrer le trafic des utilisateurs naviguant sur le site internet.", 'Cookie-banner'),
	),
	array(
		'slug' => 'marketing', 
		'title' => __("Marketing", "Cookie-banner"), 
		'infos' => __("Catégorie de cookies utilisée à des fins purement commerciales et publicitaires.", 'Cookie-banner'),
	),
);