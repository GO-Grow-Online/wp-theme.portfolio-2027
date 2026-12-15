<?php

// String replacement shortcodes (mostly for legal pages)

function phone_shortcode($atts) {
	$text = get_field('phone', 'option');
    return $text ? esc_html($text) : "";
}
add_shortcode('phone', 'phone_shortcode');


function email_shortcode($atts) {
	$text = get_field('email', 'option');
    return $text ? esc_html($text) : "";
}
add_shortcode('email', 'email_shortcode');


function address_shortcode($atts) {
	$text = get_field('address', 'option');
    return $text ? esc_html($text) : "";
}
add_shortcode('address', 'address_shortcode');


function company_shortcode($atts) {
	$text = get_field('name', 'option');
    return $text ? esc_html($text) : "";
}
add_shortcode('company', 'company_shortcode');


/**
 * Shortcode permettant d'insérer une icône Font Awesome depuis assets/static/fa/
 *
 * Exemples :
 * [icon icon="arrow-right"]
 * [icon icon="phone" label="Téléphone"]
 */
function icon_shortcode($atts) {
    $positional_icon = (is_array($atts) && isset($atts[0])) ? $atts[0] : '';
    $atts = shortcode_atts([
        'icon'  => '',
        'label' => '',
    ], $atts, 'icon');

    $icon = !empty($atts['icon']) ? $atts['icon'] : $positional_icon;
    if (empty($icon)) {
        return 'No icon';
    }

    $file_path = get_stylesheet_directory() . '/assets/static/fa/' . sanitize_file_name(preg_replace('/\.svg$/i', '', $icon)) . '.svg';
    if (!file_exists($file_path)) {
        return 'No file';
    }

    $svg   = file_get_contents($file_path);
    $label = trim($atts['label']);

    if (!empty($label)) {
        return sprintf(
            '<span class="icon" role="img" aria-label="%s"><span class="sr-only">%s</span>%s</span>',
            esc_attr($label),
            esc_html($label),
            $svg
        );
    }

    return sprintf(
        '<span class="icon" aria-hidden="true">%s</span>',
        $svg
    );
}
add_shortcode('icon', 'icon_shortcode');